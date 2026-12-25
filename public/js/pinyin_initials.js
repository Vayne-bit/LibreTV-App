// 拼音首字母：只做「首字母前缀」匹配（l b x x → 蜡笔小新），不要求完整拼音表。
// 原理：GB2312 一级汉字按拼音排序，用 23 个边界字 + Intl.Collator('zh-CN') 定位每个汉字的拼音首字母。
// 限制：多音字按默认排序给一个首字母（如「重」可能只算出 z 或 c）；全拼（labixiaoxin）不匹配。
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PinyinInitials = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
    'use strict';
    // 顺序必须按拼音 a→z；i / u / v 没有作为拼音首字母的汉字
    const BOUNDARIES = [
        ['a', '阿'], ['b', '八'], ['c', '嚓'], ['d', '搭'], ['e', '蛾'],
        ['f', '发'], ['g', '噶'], ['h', '哈'], ['j', '击'], ['k', '喀'],
        ['l', '垃'], ['m', '吗'], ['n', '拿'], ['o', '哦'], ['p', '啪'],
        ['q', '期'], ['r', '然'], ['s', '撒'], ['t', '塌'], ['w', '挖'],
        ['x', '昔'], ['y', '压'], ['z', '匝']
    ];
    let collator = null;
    try {
        if (typeof Intl !== 'undefined' && typeof Intl.Collator === 'function') {
            collator = new Intl.Collator('zh-CN');
        }
    } catch (e) { collator = null; }

    const cache = new Map();
    const CACHE_LIMIT = 3000;
    const HAN = /[\u3400-\u9fff]/;

    function initialOfChar(ch) {
        if (/[a-z0-9]/i.test(ch)) return ch.toLowerCase();
        if (!collator || !HAN.test(ch)) return '';
        let initial = '';
        for (let i = 0; i < BOUNDARIES.length; i++) {
            if (collator.compare(ch, BOUNDARIES[i][1]) >= 0) initial = BOUNDARIES[i][0];
            else break;
        }
        return initial;
    }

    function of(text) {
        const key = String(text || '');
        if (!key) return '';
        const cached = cache.get(key);
        if (cached !== undefined) return cached;
        let out = '';
        for (const ch of key) out += initialOfChar(ch);
        if (cache.size >= CACHE_LIMIT) cache.clear();
        cache.set(key, out);
        return out;
    }

    function matches(title, query) {
        const q = String(query || '').trim().toLowerCase();
        if (!q || !/^[a-z0-9]+$/.test(q)) return false;
        const initials = of(title);
        return !!initials && initials.startsWith(q);
    }

    return {
        of,
        matches,
        available: () => !!collator
    };
});
