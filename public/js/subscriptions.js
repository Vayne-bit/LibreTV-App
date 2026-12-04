// 数据源订阅：拉取订阅链接、合并进自定义源、按周期自动刷新
// 依赖 subscriptions_core.js 的解析与条目工具，依赖 api_management.js 的 customAPIs 渲染

const SUBSCRIPTION_SYNC_TIMEOUT_SECS = 20;
const SUBSCRIPTION_SYNC_MAX_PER_RUN = 5;
const SUBSCRIPTION_SYNC_CONCURRENCY = 2;
const SUBSCRIPTION_SYNC_START_DELAY_MS = 8000;
const SUBSCRIPTION_SYNC_TICK_MS = 10 * 60 * 1000;

// 设置页里展示的示例订阅：只是给用户一个能直接试的榜单，不自动导入
const RECOMMENDED_SUBSCRIPTION = {
    name: '影视源分类单（自动更新）',
    url: 'https://raw.githubusercontent.com/Alexxu845/libretv-sources/main/sources.json'
};

const subscriptionState = {
    syncing: false,
    timer: null,
    inited: false
};

function readSubscriptions() {
    try {
        return subscriptionNormalizeList(JSON.parse(localStorage.getItem(SUBSCRIPTION_STORAGE_KEY) || '[]'));
    } catch (e) {
        return [];
    }
}

function writeSubscriptions(list) {
    try {
        localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(list));
    } catch (e) { /* 存储失败不影响当前会话 */ }
    renderSubscriptionsList();
    updateSubscriptionExampleVisibility();
}

function upsertSubscription(url, name) {
    const trimmed = subscriptionTrimSlash(url);
    if (!subscriptionIsValidUrl(trimmed)) return '';
    const key = `sub_${subscriptionStableKey(trimmed)}`;
    const list = readSubscriptions();
    if (list.some(item => item.key === key)) return key;
    list.push({
        key,
        url: trimmed,
        name: name || subscriptionHostname(trimmed),
        refreshDays: 0,
        lastSyncedAt: 0,
        failStreak: 0,
        paused: false,
        addedAt: Date.now()
    });
    writeSubscriptions(list);
    return key;
}

function updateSubscription(key, patch) {
    const list = readSubscriptions();
    const entry = list.find(item => item.key === key);
    if (!entry) return;
    if (patch.name !== undefined) entry.name = patch.name;
    if (patch.refreshDays !== undefined) {
        entry.refreshDays = Math.max(0, Math.min(SUBSCRIPTION_MAX_REFRESH_DAYS, Math.round(Number(patch.refreshDays) || 0)));
        // 用户主动改周期视为「我还在意它」，解除暂停
        entry.paused = false;
    }
    writeSubscriptions(list);
}

// 删订阅记录，同时清掉它导入的自定义源（按 subUrl 匹配），返回删掉的源数量
function removeSubscription(key) {
    const entry = readSubscriptions().find(item => item.key === key);
    writeSubscriptions(readSubscriptions().filter(item => item.key !== key));
    if (entry && typeof removeCustomApisBySubscription === 'function') {
        return removeCustomApisBySubscription(entry.url);
    }
    return 0;
}

function recordSubscriptionSync(key, ok, reason) {
    const list = readSubscriptions();
    const entry = list.find(item => item.key === key);
    if (!entry) return;
    if (ok) {
        entry.lastSyncedAt = Date.now();
        entry.failStreak = 0;
        entry.paused = false;
        entry.lastError = '';
        entry.lastErrorAt = 0;
    } else {
        entry.failStreak = (entry.failStreak || 0) + 1;
        entry.paused = entry.failStreak >= SUBSCRIPTION_FAIL_THRESHOLD;
        // 记下原因，设置页和诊断信息里都能看到，用户反馈时不用只描述「同步失败」
        entry.lastError = String(reason || '未知错误').slice(0, 160);
        entry.lastErrorAt = Date.now();
        console.warn(`[订阅] 同步失败 ${entry.url}：${entry.lastError}（连续 ${entry.failStreak} 次）`);
    }
    writeSubscriptions(list);
}

// Tauri 的 make_http_request 失败时 reject 的是 { error, details } 对象而不是 Error，
// 直接 String() 会变成 "[object Object]"。统一抽成可读文案，顺带带上 details。
function subscriptionErrorText(e, fallback) {
    if (typeof e === 'string' && e.trim()) return e.trim();
    if (e && typeof e.message === 'string' && e.message.trim()) return e.message;
    if (e && typeof e.error === 'string' && e.error.trim()) {
        return e.details ? `${e.error}：${e.details}` : e.error;
    }
    return fallback || '未知错误';
}

// 拉取订阅文本
async function fetchSubscriptionText(url) {
    // 浏览器预览 / Docker 版没有 Rust 通道，退回 fetch，保证订阅功能在两种形态下都能用
    if (typeof isTauriApp !== 'function' || !isTauriApp()) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), SUBSCRIPTION_SYNC_TIMEOUT_SECS * 1000) : 0;
        try {
            const response = await fetch(url, { signal: controller ? controller.signal : undefined });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const body = await response.text();
            if (!body.trim()) throw new Error('订阅内容为空');
            return body;
        } catch (e) {
            const message = subscriptionErrorText(e);
            throw new Error(/abort/i.test(message) ? `请求超时（${SUBSCRIPTION_SYNC_TIMEOUT_SECS} 秒）` : message);
        } finally {
            clearTimeout(timer);
        }
    }

    let response;
    try {
        response = await tauriInvoke('make_http_request', {
            options: {
                url,
                method: 'GET',
                headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json, text/plain, */*' },
                timeout_secs: SUBSCRIPTION_SYNC_TIMEOUT_SECS
            }
        });
    } catch (e) {
        // 超时、DNS、TLS、被墙都走到这里，原始错误信息要留着给用户反馈用
        const message = subscriptionErrorText(e);
        throw new Error(/timeout|timed out|超时/i.test(message) ? `请求超时（${SUBSCRIPTION_SYNC_TIMEOUT_SECS} 秒）` : message);
    }
    if (!(response && response.status >= 200 && response.status < 300)) {
        throw new Error(`HTTP ${response ? response.status : '无响应'}`);
    }
    const body = response.body || '';
    if (!body.trim()) throw new Error('订阅内容为空');
    return body;
}

// 把解析结果合并进自定义源：按归一化地址去重，只追加不删除不重排
// （custom_N 是数组下标，删或重排会让已有勾选指向别的源）
// fromUrl / fromName 会记在源上，设置页里能看出这条源是哪个订阅导进来的
function mergeSubscriptionSources(parsedSources, fromUrl, fromName) {
    const added = subscriptionDiffSources(customAPIs.map(item => item.url), parsedSources);
    if (added.length === 0) return 0;
    added.forEach(source => {
        const item = { name: source.name, url: source.url, detail: source.detail || '', isAdult: !!source.isAdult };
        if (fromUrl) {
            item.subUrl = fromUrl;
            item.subName = fromName || source.name;
        }
        customAPIs.push(item);
        selectedAPIs.push('custom_' + (customAPIs.length - 1));
    });
    // 落盘和列表刷新统一走 api_management 里的入口，别再抄一份存储逻辑
    if (typeof persistCustomAPIs === 'function') persistCustomAPIs();
    return added.length;
}

// 导入一份订阅文本；fromUrl 为空表示用户手动粘贴的 JSON（不记入订阅列表）
function applySubscriptionText(text, fromUrl) {
    const parsed = subscriptionParse(text, fromUrl);
    const added = mergeSubscriptionSources(parsed.sources, fromUrl, parsed.name);
    if (fromUrl) {
        const key = upsertSubscription(fromUrl, parsed.name);
        if (key) recordSubscriptionSync(key, true);
    }
    const skipped = subscriptionSkipSummary(parsed.stats);
    const suffix = skipped ? `，跳过 ${skipped}` : '';
    if (added === 0) {
        showToast(`没有新增源${suffix}：内容与现有列表一致`, 'info');
    } else {
        showToast(`已导入 ${added} 个源${suffix}`, 'success');
    }
    return added;
}

async function syncSubscription(key) {
    const entry = readSubscriptions().find(item => item.key === key);
    if (!entry) return false;
    try {
        const text = await fetchSubscriptionText(entry.url);
        const parsed = subscriptionParse(text, entry.url);
        mergeSubscriptionSources(parsed.sources, entry.url, parsed.name || entry.name);
        recordSubscriptionSync(key, true);
        if (parsed.name && parsed.name !== entry.name) updateSubscription(key, { name: parsed.name });
        return true;
    } catch (e) {
        recordSubscriptionSync(key, false, subscriptionErrorText(e));
        return false;
    }
}

// 跑一轮到期订阅：单轮上限 5 个、并发 2
async function syncDueSubscriptions() {
    if (subscriptionState.syncing) return { synced: 0, failed: 0, skipped: true };
    if (document.hidden) return { synced: 0, failed: 0, skipped: true };
    if (navigator.onLine === false) return { synced: 0, failed: 0, skipped: true };
    const now = Date.now();
    const due = readSubscriptions().filter(item => subscriptionIsDue(item, now)).slice(0, SUBSCRIPTION_SYNC_MAX_PER_RUN);
    if (due.length === 0) return { synced: 0, failed: 0, skipped: false };

    subscriptionState.syncing = true;
    let cursor = 0;
    let synced = 0;
    let failed = 0;
    try {
        const workers = Array.from({ length: Math.min(SUBSCRIPTION_SYNC_CONCURRENCY, due.length) }, async () => {
            while (cursor < due.length) {
                const entry = due[cursor];
                cursor += 1;
                if (await syncSubscription(entry.key)) synced += 1;
                else failed += 1;
            }
        });
        await Promise.all(workers);
    } finally {
        subscriptionState.syncing = false;
    }
    return { synced, failed, skipped: false };
}

function scheduleSubscriptionSync() {
    setTimeout(() => {
        syncDueSubscriptions().catch(() => { /* 订阅刷新失败静默，设置页能看到失败次数 */ });
    }, SUBSCRIPTION_SYNC_START_DELAY_MS);
    if (subscriptionState.timer) clearInterval(subscriptionState.timer);
    subscriptionState.timer = setInterval(() => {
        syncDueSubscriptions().catch(() => { /* 同上 */ });
    }, SUBSCRIPTION_SYNC_TICK_MS);
}

// --- 设置页 UI ---

function subscriptionTimeAgo(ts) {
    if (!ts) return '从未同步';
    // 复用「我的 → 历史」那套相对时间文案，避免同一件事两套算法
    return typeof formatTimestamp === 'function'
        ? formatTimestamp(ts)
        : `${Math.max(1, Math.round((Date.now() - ts) / 60000))} 分钟前`;
}

function renderSubscriptionsList() {
    const container = document.getElementById('subscriptionsList');
    if (!container) return;
    const list = readSubscriptions();
    if (list.length === 0) {
        container.innerHTML = '<p class="text-xs text-gray-500 text-center my-2">还没有订阅</p>';
        return;
    }
    container.innerHTML = list.map(entry => {
        const pausedTag = entry.paused ? '<span class="subscription-paused">已暂停</span>' : '';
        const failText = entry.failStreak > 0 ? ` · 连续失败 ${entry.failStreak} 次` : '';
        const optionList = SUBSCRIPTION_REFRESH_OPTIONS.map(days =>
            `<option value="${days}"${days === entry.refreshDays ? ' selected' : ''}>${escapeHtml(subscriptionRefreshLabel(days))}</option>`
        ).join('');
        // 失败原因直接摊在列表里，用户反馈时能复制，不用靠「同步失败」四个字猜
        const errorLine = entry.lastError
            ? `<div class="subscription-error">最近失败：${escapeHtml(entry.lastError)}</div>`
            : '';
        return `
            <div class="subscription-item">
                <div class="subscription-info">
                    <div class="subscription-name">${escapeHtml(entry.name)}${pausedTag}</div>
                    <div class="subscription-url">${escapeHtml(entry.url)}</div>
                    <div class="subscription-meta">上次同步：${escapeHtml(subscriptionTimeAgo(entry.lastSyncedAt))}${escapeHtml(failText)}</div>
                    ${errorLine}
                </div>
                <div class="subscription-actions">
                    <select data-sub-refresh="${escapeHtml(entry.key)}" aria-label="刷新周期">${optionList}</select>
                    <button type="button" class="btn-secondary" data-sync-key="${escapeHtml(entry.key)}">立即同步</button>
                    <button type="button" class="btn-danger btn-secondary" data-remove-key="${escapeHtml(entry.key)}">删除</button>
                </div>
            </div>
        `;
    }).join('');
}

async function importSubscriptionFromUrl(explicitUrl) {
    const input = document.getElementById('subscriptionUrlInput');
    const fromExample = typeof explicitUrl === 'string' && explicitUrl.length > 0;
    const url = fromExample ? explicitUrl : (input ? input.value.trim() : '');
    if (!subscriptionIsValidUrl(url)) {
        showToast('请填写订阅地址（http:// 或 https:// 开头）', 'warning');
        return;
    }
    try {
        const text = await fetchSubscriptionText(url);
        applySubscriptionText(text, url);
        if (!fromExample && input) input.value = '';
    } catch (e) {
        showToast(`订阅导入失败：${subscriptionErrorText(e)}`, 'error');
    }
}

async function syncSubscriptionNow(key) {
    const ok = await syncSubscription(key);
    const entry = readSubscriptions().find(item => item.key === key);
    if (ok) showToast(`已同步 ${entry ? entry.name : '订阅'}`, 'success');
    else if (entry && entry.paused) showToast(`同步失败，已连续失败 ${SUBSCRIPTION_FAIL_THRESHOLD} 次，自动暂停`, 'error');
    else showToast('同步失败，可稍后重试', 'error');
}

function removeSubscriptionWithToast(key) {
    const entry = readSubscriptions().find(item => item.key === key);
    const name = entry ? entry.name : '这个订阅';
    const sourceCount = entry ? customAPIs.filter(item => item.subUrl === entry.url).length : 0;
    const detail = sourceCount > 0 ? `该订阅导入的 ${sourceCount} 个源也会一并删除。` : '这个订阅还没有导入任何源。';
    if (typeof showConfirmDialog !== 'function') {
        removeSubscription(key);
        return;
    }
    showConfirmDialog({
        title: '删除订阅',
        message: `确定删除订阅「${name}」？${detail}`,
        confirmText: '删除'
    }).then(ok => {
        if (!ok) return;
        const removed = removeSubscription(key);
        showToast(removed > 0 ? `已删除订阅，并移除 ${removed} 个导入的源` : '已删除订阅', removed > 0 ? 'success' : 'info');
    });
}

// 示例订阅一旦导入，就把示例那一行收起来；删除订阅后它自然又会出现
function updateSubscriptionExampleVisibility() {
    const example = document.getElementById('subscriptionExample');
    if (!example) return;
    const imported = readSubscriptions().some(item => item.url === RECOMMENDED_SUBSCRIPTION.url);
    example.classList.toggle('hidden', imported);
}

function exportSourceListFromSettings() {
    const content = subscriptionExport(customAPIs, 'LibreTV 源列表');
    const download = () => {
        if (typeof saveStringAsFile !== 'function') {
            showToast('导出失败：当前环境不支持写文件', 'error');
            return;
        }
        saveStringAsFile(content, 'libretv-sources.json');
        showToast('源列表已下载', 'success');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(content)
            .then(() => showToast('源列表已复制到剪贴板', 'success'))
            .catch(download);
    } else {
        download();
    }
}

function setupSubscriptionEvents() {
    const importBtn = document.getElementById('subscriptionImportBtn');
    if (importBtn) importBtn.addEventListener('click', () => importSubscriptionFromUrl());
    const exampleBtn = document.getElementById('subscriptionExampleBtn');
    if (exampleBtn) exampleBtn.addEventListener('click', () => importSubscriptionFromUrl(RECOMMENDED_SUBSCRIPTION.url));
    const urlInput = document.getElementById('subscriptionUrlInput');
    if (urlInput) {
        urlInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') importSubscriptionFromUrl();
        });
    }
    const container = document.getElementById('subscriptionsList');
    if (!container) return;
    container.addEventListener('change', event => {
        const select = event.target.closest('[data-sub-refresh]');
        if (!select) return;
        updateSubscription(select.dataset.subRefresh, { refreshDays: Number(select.value) });
    });
    container.addEventListener('click', event => {
        const syncBtn = event.target.closest('[data-sync-key]');
        if (syncBtn) {
            syncSubscriptionNow(syncBtn.dataset.syncKey);
            return;
        }
        const removeBtn = event.target.closest('[data-remove-key]');
        if (removeBtn) removeSubscriptionWithToast(removeBtn.dataset.removeKey);
    });
}

function initSubscriptions() {
    if (subscriptionState.inited) return;
    subscriptionState.inited = true;
    renderSubscriptionsList();
    updateSubscriptionExampleVisibility();
    setupSubscriptionEvents();
    scheduleSubscriptionSync();
}
