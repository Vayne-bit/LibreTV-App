// 换源情报：源健康档案 + 自动换源预算。
// 思路参考 PandaTv 的 SwitchBudgetRules / HealthRules / SourceHealthStore：
//   - 健康分 = 四维加权（可用率 / 稳定性 / 起播速度 / 画质）+ 按半衰期时间衰减，新源回落到 baseline
//   - 自动换源有每集上限 + 最小间隔；失败源进入冷却；手动换源不占预算
//   - 两级档案：源级（全局）+ 作品×集（更贴近当前这部片）
// 数据存 localStorage（switchIntelV1），写入节流；读取时实时算分，旧分数会自然衰减。
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(root);
    else root.SwitchIntel = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
    'use strict';
    const STORAGE_KEY = 'switchIntelV1';
    const DAY_MS = 86400000;
    const cfg = {
        maxSwitchesPerEpisode: 2,
        minIntervalSec: 90,
        failedSourceCooldownSec: 300,
        halfLifeDays: 7,
        baseline: 0.5,
        slowStartupSec: 8,
        playFloorSec: 5,
        weights: { availability: 0.40, stability: 0.35, speed: 0.15, quality: 0.10 },
        globalLimit: 128,
        workLimit: 400,
        saveThrottleMs: 3000
    };
    const FAILURE_KINDS = ['catalogue', 'probe', 'firstSegment', 'stall', 'alignment'];

    function clamp01(value) {
        if (!Number.isFinite(value)) return 0;
        return Math.max(0, Math.min(1, value));
    }

    function normalizeTitle(title) {
        return String(title || '').replace(/[\s\p{P}]/gu, '').toLowerCase();
    }

    function emptyFailures() {
        const failures = {};
        FAILURE_KINDS.forEach(kind => { failures[kind] = 0; });
        return failures;
    }

    function emptyEntry(at) {
        return {
            success: 0, failures: emptyFailures(), playSec: 0, stallSec: 0,
            startupMsSum: 0, startupN: 0, qualityRank: null,
            lastSuccessAt: null, lastFailureAt: null, lastFailureKind: null,
            cooldownUntil: null, scoredAt: at || 0, score: 0
        };
    }

    function failureTotal(failures) {
        if (!failures) return 0;
        let total = 0;
        FAILURE_KINDS.forEach(kind => { total += Number(failures[kind]) || 0; });
        return total;
    }

    function scoreOf(entry, at, conf) {
        const e = entry || emptyEntry(at);
        const c = conf || cfg;
        const ageDays = Math.max(0, (at - (Number(e.scoredAt) || 0)) / DAY_MS);
        const decay = Math.pow(0.5, ageDays / c.halfLifeDays);
        const total = failureTotal(e.failures);
        const availability = (e.success + 1) / (e.success + total + 2);
        const stability = 1 - clamp01(e.stallSec / Math.max(e.playSec, c.playFloorSec));
        const speed = e.startupN > 0
            ? 1 - clamp01((e.startupMsSum / e.startupN / 1000) / c.slowStartupSec)
            : 0.5;
        const quality = e.qualityRank != null ? clamp01(e.qualityRank / 4) : 0.5;
        const w = c.weights;
        const raw = clamp01(w.availability * availability + w.stability * stability + w.speed * speed + w.quality * quality);
        return clamp01(decay * raw + (1 - decay) * c.baseline);
    }

    function verdictOf(entry, at, conf) {
        const c = conf || cfg;
        const e = entry || emptyEntry(at);
        const cooled = e.cooldownUntil != null && e.cooldownUntil > at;
        return { cooled, rank: cooled ? -1 : scoreOf(e, at, c) };
    }

    function compareVerdicts(a, b) {
        const cooledDiff = (a && a.cooled ? 1 : 0) - (b && b.cooled ? 1 : 0);
        if (cooledDiff !== 0) return cooledDiff;
        return (b && b.rank ? b.rank : 0) - (a && a.rank ? a.rank : 0);
    }

    function refresh(entry, at, conf) {
        entry.scoredAt = at;
        entry.score = scoreOf(entry, at, conf);
        return entry;
    }

    function applyFailure(entry, kind, at, conf, cooldownSec) {
        const c = conf || cfg;
        const e = entry || emptyEntry(at);
        if (FAILURE_KINDS.indexOf(kind) < 0) kind = 'stall';
        e.failures[kind] = (Number(e.failures[kind]) || 0) + 1;
        e.lastFailureAt = at;
        e.lastFailureKind = kind;
        e.cooldownUntil = at + (cooldownSec == null ? c.failedSourceCooldownSec : cooldownSec) * 1000;
        return refresh(e, at, c);
    }

    function applySuccess(entry, at, patch, conf) {
        const c = conf || cfg;
        const e = entry || emptyEntry(at);
        const p = patch || {};
        e.success += 1;
        e.lastSuccessAt = at;
        e.cooldownUntil = null;
        e.lastFailureKind = null;
        if (Number.isFinite(p.startupMs) && p.startupMs >= 0) {
            e.startupMsSum += p.startupMs;
            e.startupN += 1;
        }
        if (p.qualityRank != null) e.qualityRank = Number(p.qualityRank);
        return refresh(e, at, c);
    }

    // 自动换源预算：只统计 mode === 'auto' 的事件（手动换源不占预算）
    function evaluateBudget(events, at, conf) {
        const c = conf || cfg;
        const auto = (events || []).filter(event => event && event.mode === 'auto');
        const attempts = auto.length;
        if (attempts >= c.maxSwitchesPerEpisode) return { allowed: false, reason: 'limit', attempts };
        if (auto.length) {
            const last = auto.reduce((max, event) => Math.max(max, Number(event.at) || 0), 0);
            if (at - last < c.minIntervalSec * 1000) return { allowed: false, reason: 'interval', attempts };
        }
        return { allowed: true, reason: null, attempts };
    }

    // ---- 存储 ----
    let store = emptyStore();
    let loaded = false;
    let lastSaveAt = 0;
    let saveTimer = null;

    function emptyStore() {
        return { sources: {}, works: {}, events: {}, updatedAt: 0 };
    }

    function storage() {
        try { return root && root.localStorage ? root.localStorage : null; } catch (e) { return null; }
    }

    function ensureLoaded() {
        if (loaded) return;
        loaded = true;
        const ls = storage();
        if (!ls) return;
        try {
            const raw = JSON.parse(ls.getItem(STORAGE_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                store = {
                    sources: raw.sources && typeof raw.sources === 'object' ? raw.sources : {},
                    works: raw.works && typeof raw.works === 'object' ? raw.works : {},
                    events: raw.events && typeof raw.events === 'object' ? raw.events : {},
                    updatedAt: Number(raw.updatedAt) || 0
                };
            }
        } catch (e) { store = emptyStore(); }
    }

    function trimMap(map, limit) {
        const keys = Object.keys(map);
        if (keys.length <= limit) return;
        keys.slice(0, keys.length - limit).forEach(key => { delete map[key]; });
    }

    function flush(force) {
        const now = Date.now();
        if (!force && now - lastSaveAt < cfg.saveThrottleMs) return;
        lastSaveAt = now;
        store.updatedAt = now;
        const ls = storage();
        if (!ls) return;
        try { ls.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) { /* 存储满了不影响播放 */ }
    }

    function scheduleSave() {
        if (saveTimer) return;
        saveTimer = setTimeout(() => { saveTimer = null; flush(false); }, cfg.saveThrottleMs);
        if (saveTimer && typeof saveTimer.unref === 'function') saveTimer.unref();
    }

    function workKeyOf(title, episodeIndex) {
        const key = normalizeTitle(title);
        if (!key) return '';
        return key + '|' + (Number(episodeIndex) || 0);
    }

    function workEntries(workKey) {
        if (!workKey) return null;
        if (!store.works[workKey]) store.works[workKey] = {};
        return store.works[workKey];
    }

    function ensureEntry(map, key, at) {
        if (!key) return emptyEntry(at);
        if (!map[key]) map[key] = emptyEntry(at);
        return map[key];
    }

    function mergeWork(globalEntry, workEntry, at) {
        if (!workEntry) return verdictOf(globalEntry, at, cfg);
        const verdict = verdictOf(workEntry, at, cfg);
        const globalCooled = !!(globalEntry && globalEntry.cooldownUntil != null && globalEntry.cooldownUntil > at);
        const cooled = verdict.cooled || globalCooled;
        return { cooled, rank: cooled ? -1 : verdict.rank };
    }

    // ---- 对外 API ----
    function evaluateAutoSwitch(ctx) {
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const key = workKeyOf(c.title, c.episodeIndex);
        const events = key && Array.isArray(store.events[key]) ? store.events[key] : [];
        return evaluateBudget(events, now, cfg);
    }

    function recordAutoSwitch(ctx) {
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const key = workKeyOf(c.title, c.episodeIndex);
        if (!key) return;
        if (!Array.isArray(store.events[key])) store.events[key] = [];
        store.events[key].push({ at: now, mode: 'auto', source: c.sourceCode || '' });
        if (store.events[key].length > 12) store.events[key] = store.events[key].slice(-12);
        trimMap(store.events, cfg.workLimit);
        scheduleSave();
    }

    function recordFailure(sourceCode, kind, ctx) {
        if (!sourceCode) return null;
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const globalEntry = ensureEntry(store.sources, sourceCode, now);
        applyFailure(globalEntry, kind, now, cfg);
        trimMap(store.sources, cfg.globalLimit);
        const wEntries = workEntries(workKeyOf(c.title, c.episodeIndex));
        if (wEntries) {
            const wEntry = ensureEntry(wEntries, sourceCode, now);
            applyFailure(wEntry, kind, now, cfg);
            trimMap(store.works, cfg.workLimit);
        }
        scheduleSave();
        return verdictOf(globalEntry, now, cfg);
    }

    function recordSuccess(sourceCode, ctx) {
        if (!sourceCode) return null;
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const patch = { startupMs: c.startupMs, qualityRank: c.qualityRank };
        const globalEntry = ensureEntry(store.sources, sourceCode, now);
        applySuccess(globalEntry, now, patch, cfg);
        trimMap(store.sources, cfg.globalLimit);
        const wEntries = workEntries(workKeyOf(c.title, c.episodeIndex));
        if (wEntries) {
            const wEntry = ensureEntry(wEntries, sourceCode, now);
            applySuccess(wEntry, now, patch, cfg);
            trimMap(store.works, cfg.workLimit);
        }
        scheduleSave();
        return verdictOf(globalEntry, now, cfg);
    }

    function addStall(sourceCode, ctx, seconds, nowArg) {
        if (!sourceCode) return;
        ensureLoaded();
        const c = ctx || {};
        const now = nowArg != null ? nowArg : Date.now();
        const sec = Number(seconds) || 1;
        const targets = [ensureEntry(store.sources, sourceCode, now)];
        const wEntries = workEntries(workKeyOf(c.title, c.episodeIndex));
        if (wEntries) targets.push(ensureEntry(wEntries, sourceCode, now));
        targets.forEach(entry => { entry.stallSec += sec; });
        scheduleSave();
    }

    function addPlayTime(sourceCode, ctx, seconds, nowArg) {
        if (!sourceCode) return;
        ensureLoaded();
        const c = ctx || {};
        const now = nowArg != null ? nowArg : Date.now();
        const sec = Number(seconds) || 0;
        if (sec <= 0) return;
        const targets = [ensureEntry(store.sources, sourceCode, now)];
        const wEntries = workEntries(workKeyOf(c.title, c.episodeIndex));
        if (wEntries) targets.push(ensureEntry(wEntries, sourceCode, now));
        targets.forEach(entry => { entry.playSec += sec; });
        scheduleSave();
    }

    function healthOf(sourceCode, ctx) {
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const globalEntry = store.sources[sourceCode];
        const wEntries = c.title ? store.works[workKeyOf(c.title, c.episodeIndex)] : null;
        const workEntry = wEntries ? wEntries[sourceCode] : null;
        return mergeWork(globalEntry, workEntry, now);
    }

    function budgetInfo(ctx) {
        ensureLoaded();
        const c = ctx || {};
        const now = Number(c.now) || Date.now();
        const key = workKeyOf(c.title, c.episodeIndex);
        const events = key && Array.isArray(store.events[key]) ? store.events[key].filter(e => e && e.mode === 'auto') : [];
        const last = events.reduce((max, e) => Math.max(max, Number(e.at) || 0), 0);
        return {
            used: events.length,
            limit: cfg.maxSwitchesPerEpisode,
            lastAt: last || null,
            nextAllowedAt: events.length >= cfg.maxSwitchesPerEpisode
                ? null
                : (last ? last + cfg.minIntervalSec * 1000 : now)
        };
    }

    function reset() {
        store = emptyStore();
        loaded = true;
        lastSaveAt = 0;
        const ls = storage();
        if (ls) { try { ls.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ } }
    }

    if (root && typeof root.addEventListener === 'function') {
        root.addEventListener('pagehide', () => flush(true));
    }

    return {
        cfg,
        FAILURE_KINDS,
        evaluateAutoSwitch,
        recordAutoSwitch,
        recordFailure,
        recordSuccess,
        addStall,
        addPlayTime,
        healthOf,
        budgetInfo,
        flush: () => flush(true),
        reset,
        normalizeTitle,
        _test: { scoreOf, verdictOf, compareVerdicts, applyFailure, applySuccess, evaluateBudget, emptyEntry }
    };
});
