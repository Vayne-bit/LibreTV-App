// 数据源订阅解析：兼容 LibreTV-SourceList / TVBOX / 裸数组三种格式
// 纯函数，不碰 DOM，自检脚本 scripts/check-subscriptions.mjs 直接加载本文件
//
// 本项目只存「主机根地址」，搜索时由 Rust 侧拼 /api.php/provide/vod/?ac=videolist&wd=
// （见 src-tauri/src/lib.rs 的 API_PATH_DEFAULTS），所以导入时必须把源地址归一化成主机根。

const SUBSCRIPTION_MAX_VOD_SOURCES = 50;
const SUBSCRIPTION_FAIL_THRESHOLD = 3;
const SUBSCRIPTION_REFRESH_OPTIONS = [0, 1, 3, 7, 14, 30];
const SUBSCRIPTION_MAX_REFRESH_DAYS = 365;
const SUBSCRIPTION_STORAGE_KEY = 'sourceSubscriptions';

// 采集站标准搜索路径：导入时剥掉，导出时补回
const SUBSCRIPTION_CMS_PATH = '/api.php/provide/vod';

const SUBSCRIPTION_SKIP_LABELS = {
    spider: 'spider 源',
    xml: '非 JSON 接口',
    unsearchable: '不支持搜索',
    invalidPath: '接口路径不标准',
    invalidUrl: '地址无效'
};

function subscriptionTrimSlash(url) {
    return String(url || '').trim().replace(/\/+$/, '');
}

function subscriptionIsValidUrl(url) {
    const text = String(url || '').trim();
    if (!/^https?:\/\/\S+$/i.test(text)) return false;
    try {
        const parsed = new URL(text);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0;
    } catch (e) {
        return false;
    }
}

function subscriptionHostname(url) {
    try {
        return new URL(url).hostname;
    } catch (e) {
        return String(url || '');
    }
}

// 由地址生成稳定短 key（djb2 变体）
function subscriptionStableKey(input) {
    const text = String(input || '');
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
    return h.toString(36);
}

// 完整接口地址 → 主机根地址。返回 { ok, url, reason }
// 只接受标准采集接口：剥掉 /api.php/provide/vod 后必须不剩路径、不带查询串，
// 否则 Rust 侧拼出来的地址必然 404（本应用不支持自定义搜索路径）。
function subscriptionToHostBase(url) {
    const text = subscriptionTrimSlash(url);
    if (!subscriptionIsValidUrl(text)) return { ok: false, reason: 'invalidUrl' };
    let parsed;
    try {
        parsed = new URL(text);
    } catch (e) {
        return { ok: false, reason: 'invalidUrl' };
    }
    if (parsed.search || parsed.hash) return { ok: false, reason: 'invalidPath' };
    let path = parsed.pathname.replace(/\/+$/, '');
    if (path.toLowerCase().endsWith(SUBSCRIPTION_CMS_PATH)) {
        path = path.slice(0, path.length - SUBSCRIPTION_CMS_PATH.length).replace(/\/+$/, '');
    }
    if (path) return { ok: false, reason: 'invalidPath' };
    return { ok: true, url: `${parsed.protocol}//${parsed.host}` };
}

// 主机根地址 → 完整接口地址（导出用，方便 LibreXTV / TVBOX 直接吃）
function subscriptionToApiUrl(hostBase) {
    return subscriptionTrimSlash(hostBase) + SUBSCRIPTION_CMS_PATH;
}

// 宽容 JSON：剥掉注释与尾逗号，TVBOX 共享配置里很常见，标准 JSON.parse 会失败
function subscriptionStripComments(text) {
    let out = '';
    let inString = false;
    let inLine = false;
    let inBlock = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];
        if (inLine) {
            if (ch === '\n' || ch === '\r') {
                inLine = false;
                out += ch;
            }
            continue;
        }
        if (inBlock) {
            if (ch === '*' && next === '/') {
                inBlock = false;
                i += 1;
            }
            continue;
        }
        if (inString) {
            out += ch;
            if (ch === '\\') {
                out += next === undefined ? '' : next;
                i += 1;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ch;
            continue;
        }
        if (ch === '/' && next === '/') {
            inLine = true;
            i += 1;
            continue;
        }
        if (ch === '/' && next === '*') {
            inBlock = true;
            i += 1;
            continue;
        }
        out += ch;
    }
    return out;
}

function subscriptionStripTrailingCommas(text) {
    let out = '';
    let inString = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inString) {
            out += ch;
            if (ch === '\\') {
                out += text[i + 1] === undefined ? '' : text[i + 1];
                i += 1;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ch;
            continue;
        }
        if (ch === ',') {
            let j = i + 1;
            while (j < text.length && /\s/.test(text[j])) j += 1;
            if (text[j] === '}' || text[j] === ']') continue;
        }
        out += ch;
    }
    return out;
}

function subscriptionParseRelaxedJson(text) {
    const raw = String(text || '').replace(/^\uFEFF/, '');
    return JSON.parse(subscriptionStripTrailingCommas(subscriptionStripComments(raw)));
}

function subscriptionStr(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function subscriptionPushSkip(stats, reason, name) {
    stats.skipped += 1;
    stats.skippedByReason[reason] = (stats.skippedByReason[reason] || 0) + 1;
    if (name && stats.skippedSamples.length < 3) stats.skippedSamples.push(name);
}

function subscriptionNewStats(format) {
    return { format, skipped: 0, skippedByReason: {}, skippedSamples: [], truncated: 0 };
}

// spider 判定必须先于协议校验：csp_xxx / ./json 这类本就不是 http(s) 地址
const SUBSCRIPTION_SPIDER_PATTERN = /^csp_|\.(?:jar|js|py)(?:[?#].*)?$/i;
const SUBSCRIPTION_LOCAL_ASSET_PATTERN = /^\.{0,2}\//;
const SUBSCRIPTION_CMS_PATTERN = /\/api\.php\/provide\/vod(?![\w-])(?![^?#]*\/at\/xml)/i;

// 收集一个点播源：归一化 + 去重 + 上限
function subscriptionPushVod(raw, sources, seen, stats) {
    const name = subscriptionStr(raw.name) || subscriptionStr(raw.key);
    const candidate = subscriptionTrimSlash(subscriptionStr(raw.url) || subscriptionStr(raw.api) || '');
    if (!candidate) {
        subscriptionPushSkip(stats, 'invalidUrl', name);
        return;
    }
    const base = subscriptionToHostBase(candidate);
    if (!base.ok) {
        subscriptionPushSkip(stats, base.reason, name);
        return;
    }
    if (seen.has(base.url)) return;
    if (sources.length >= SUBSCRIPTION_MAX_VOD_SOURCES) {
        stats.truncated += 1;
        return;
    }
    seen.add(base.url);
    const detailRaw = subscriptionStr(raw.detail);
    const detail = detailRaw ? subscriptionToHostBase(detailRaw) : { ok: false };
    sources.push({
        name: name || subscriptionHostname(base.url),
        url: base.url,
        detail: detail.ok ? detail.url : '',
        isAdult: raw.isAdult === true
    });
}

function subscriptionNormalizeArray(data, stats) {
    const sources = [];
    const seen = new Set();
    data.forEach(item => {
        if (!item || typeof item !== 'object') {
            subscriptionPushSkip(stats, 'invalidUrl');
            return;
        }
        subscriptionPushVod(item, sources, seen, stats);
    });
    return sources;
}

// TVBOX：sites 里只有 type 1（或路径像标准采集接口）的 JSON 源能用，
// spider / XML / 不可搜索的直接跳过并计数，避免用户以为「导入了但没源」。
function subscriptionNormalizeTvbox(sites, stats) {
    const sources = [];
    const seen = new Set();
    sites.forEach(site => {
        if (!site || typeof site !== 'object') return;
        const api = subscriptionStr(site.api) || subscriptionStr(site.url) || '';
        const name = subscriptionStr(site.name) || subscriptionStr(site.key);
        if (api && (SUBSCRIPTION_SPIDER_PATTERN.test(api) || SUBSCRIPTION_LOCAL_ASSET_PATTERN.test(api))) {
            subscriptionPushSkip(stats, 'spider', name);
            return;
        }
        if (!api || !/^https?:\/\//i.test(api)) {
            subscriptionPushSkip(stats, 'invalidUrl', name);
            return;
        }
        if (site.searchable === 0 || site.searchable === '0') {
            subscriptionPushSkip(stats, 'unsearchable', name);
            return;
        }
        const type = Number(site.type === undefined ? -1 : site.type);
        const isJsonApi = type === 1 || (type !== 3 && SUBSCRIPTION_CMS_PATTERN.test(api));
        if (!isJsonApi) {
            subscriptionPushSkip(stats, 'xml', name);
            return;
        }
        subscriptionPushVod({ name, url: api }, sources, seen, stats);
    });
    return sources;
}

// 解析订阅文本（JSON 字符串）。失败时抛错，调用方负责提示。
function subscriptionParse(text, subscriptionUrl) {
    let data;
    try {
        data = subscriptionParseRelaxedJson(text);
    } catch (e) {
        throw new Error('订阅内容不是合法的 JSON');
    }
    return subscriptionNormalize(data, subscriptionUrl);
}

// 解析已 JSON.parse 的结构
function subscriptionNormalize(data, subscriptionUrl) {
    const listName = subscriptionUrl ? subscriptionHostname(subscriptionUrl) : '';

    if (Array.isArray(data)) {
        const stats = subscriptionNewStats('array');
        const sources = subscriptionNormalizeArray(data, stats);
        if (sources.length === 0) throw new Error('订阅内容里没有可用的源');
        return { name: listName, sources, stats };
    }
    if (!data || typeof data !== 'object') throw new Error('订阅内容格式不正确');

    const isTvbox = Array.isArray(data.sites) || Array.isArray(data.lives);
    const stats = subscriptionNewStats(isTvbox ? 'tvbox' : 'libretv');
    let sources;
    if (isTvbox) {
        sources = subscriptionNormalizeTvbox(Array.isArray(data.sites) ? data.sites : [], stats);
    } else {
        if (!Array.isArray(data.sources)) throw new Error('订阅内容格式不正确');
        sources = subscriptionNormalizeArray(data.sources, stats);
    }
    // 本应用只有点播，订阅里的直播源一律忽略，但要告诉用户忽略了几条
    const liveCount = (Array.isArray(data.lives) ? data.lives.length : 0)
        + (Array.isArray(data.liveSources) ? data.liveSources.length : 0);
    if (liveCount > 0) stats.skippedByReason.live = liveCount;

    if (sources.length === 0) throw new Error('订阅内容里没有可用的源');
    return { name: subscriptionStr(data.name) || listName, sources, stats };
}

// 导出为 LibreTV-SourceList v2，可分享、可被 LibreXTV / TVBOX 直接导入
function subscriptionExport(sources, name) {
    const list = (Array.isArray(sources) ? sources : []).map(source => {
        const item = { name: source.name || subscriptionHostname(source.url), url: subscriptionToApiUrl(source.url) };
        if (source.detail) item.detail = source.detail;
        if (source.isAdult) item.isAdult = true;
        return item;
    });
    return JSON.stringify({ name: name || '我的源列表', version: 2, sources: list }, null, 2);
}

function subscriptionSkipSummary(stats) {
    if (!stats) return '';
    const parts = [];
    Object.keys(stats.skippedByReason || {}).forEach(reason => {
        const count = stats.skippedByReason[reason];
        if (!count) return;
        const label = reason === 'live' ? '直播源' : (SUBSCRIPTION_SKIP_LABELS[reason] || reason);
        parts.push(`${label} ${count}`);
    });
    if (stats.truncated) parts.push(`超出上限 ${stats.truncated}`);
    return parts.join('、');
}

// 合并前的差集：给定本地已有的地址集合，返回真正需要新增的源
// （按归一化地址去重；只追加不删除，custom_N 是数组下标，删或重排会让已有勾选指向别的源）
function subscriptionDiffSources(existingUrls, parsedSources) {
    // 两边都过一遍归一化：本地可能是手填的完整接口地址，解析结果已经是主机根
    const canonical = url => {
        const base = subscriptionToHostBase(url);
        return base.ok ? base.url : subscriptionTrimSlash(url);
    };
    const existing = new Set((existingUrls || []).map(canonical));
    const added = [];
    (parsedSources || []).forEach(source => {
        if (!source || !source.url) return;
        const url = canonical(source.url);
        if (existing.has(url)) return;
        existing.add(url);
        added.push(source);
    });
    return added;
}

// --- 订阅条目 ---

function subscriptionRefreshLabel(days) {
    return days > 0 ? `每 ${days} 天` : '关闭自动刷新';
}

function subscriptionIsDue(entry, now) {
    if (!entry || entry.paused) return false;
    if (!Number.isFinite(entry.refreshDays) || entry.refreshDays <= 0) return false;
    if (!entry.lastSyncedAt) return true;
    return now - entry.lastSyncedAt >= entry.refreshDays * 24 * 60 * 60 * 1000;
}

// 清洗订阅列表：坏数据丢弃、周期夹到合法范围、同 key 只留一条
function subscriptionNormalizeList(raw) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const seen = new Set();
    raw.forEach(item => {
        if (!item || typeof item !== 'object') return;
        const url = subscriptionTrimSlash(item.url);
        if (!subscriptionIsValidUrl(url)) return;
        const key = subscriptionStr(item.key) || `sub_${subscriptionStableKey(url)}`;
        if (seen.has(key)) return;
        seen.add(key);
        const days = typeof item.refreshDays === 'number' && Number.isFinite(item.refreshDays)
            ? Math.max(0, Math.min(SUBSCRIPTION_MAX_REFRESH_DAYS, Math.round(item.refreshDays)))
            : 0;
        result.push({
            key,
            url,
            name: subscriptionStr(item.name) || subscriptionHostname(url),
            refreshDays: days,
            lastSyncedAt: Number.isFinite(item.lastSyncedAt) ? item.lastSyncedAt : 0,
            failStreak: Number.isFinite(item.failStreak) ? Math.max(0, item.failStreak) : 0,
            paused: item.paused === true,
            addedAt: Number.isFinite(item.addedAt) ? item.addedAt : 0,
            // 最近一次失败原因：给设置页和诊断信息用，方便用户反馈时带上
            lastError: subscriptionStr(item.lastError) || '',
            lastErrorAt: Number.isFinite(item.lastErrorAt) ? item.lastErrorAt : 0
        });
    });
    return result;
}
