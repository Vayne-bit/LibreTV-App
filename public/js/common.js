// Shared helpers for index.html and player.html

const NO_COVER_IMAGE = 'image/nomedia.png';

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isTauriApp() {
    return !!(window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function');
}

function tauriInvoke(command, args) {
    if (!isTauriApp()) return Promise.reject(new Error('Tauri API unavailable'));
    return window.__TAURI_INTERNALS__.invoke(command, args || {});
}

function getAndroidBridge() {
    return window.LibreTVAndroid || null;
}

// 大屏版式断点（和 app.css 的 960×560 保持一致）：只有大屏才需要横版剧照当背景
function isWideLayout() {
    return !!(window.matchMedia && window.matchMedia('(min-width: 960px) and (min-height: 560px)').matches);
}

// Tauri serves custom schemes as http://<scheme>.localhost on Windows/Android and <scheme>://localhost elsewhere.
function imageProxyUrl(src) {
    if (!isTauriApp() || !src) return '';
    const base = window.location.protocol === 'tauri:' ? 'imgproxy://localhost/' : 'http://imgproxy.localhost/';
    return `${base}?u=${encodeURIComponent(src)}`;
}

function isDoubanImage(src) {
    return /(^https?:)?\/\/[^/]*doubanio\.com\//i.test(src || '');
}

// size: 's' (list) | 'm' (banner / large screens)
function doubanCover(src, size = 's') {
    if (!src) return '';
    return src.replace(/@.*$/, '').replace(/\/[sml]_ratio_poster\//, `/${size}_ratio_poster/`);
}

// Douban rejects requests without a douban.com Referer, so its covers always go through the proxy.
function posterSrc(src, size = 's') {
    if (!src || !/^https?:\/\//i.test(src)) return NO_COVER_IMAGE;
    if (isDoubanImage(src)) return imageProxyUrl(doubanCover(src, size)) || doubanCover(src, size);
    return src;
}

function posterImgHtml(src, alt, extraClass = '', size = '') {
    const original = src && /^https?:\/\//i.test(src) ? src : '';
    // 大屏卡片比手机大，豆瓣小图（s）放大会发虚，默认升一档到 m
    const coverSize = size || (typeof isWideLayout === 'function' && isWideLayout() ? 'm' : 's');
    return `<img src="${escapeHtml(posterSrc(original, coverSize))}" alt="${escapeHtml(alt)}" class="${extraClass}"
        data-poster="${escapeHtml(original)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false">`;
}

// 海报淡入：加载完成才显示，避免大图一截一截跳出来（CSS 里 .poster-thumb img 默认 opacity:0）
document.addEventListener('load', (event) => {
    const img = event.target;
    if (img && img.tagName === 'IMG' && img.dataset && 'poster' in img.dataset) img.classList.add('poster-loaded');
}, true);
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('img[data-poster]').forEach(img => {
        if (img.complete && img.naturalWidth > 0) img.classList.add('poster-loaded');
    });
});

// Fallback chain for posters: direct -> image proxy -> local placeholder.
document.addEventListener('error', (event) => {
    const img = event.target;
    if (!img || img.tagName !== 'IMG' || !('poster' in img.dataset)) return;
    const original = img.dataset.poster;
    const proxied = imageProxyUrl(original);
    if (original && proxied && img.dataset.stage !== 'proxy' && img.src !== proxied) {
        img.dataset.stage = 'proxy';
        img.src = proxied;
        return;
    }
    if (!img.src.endsWith(NO_COVER_IMAGE)) {
        img.dataset.stage = 'placeholder';
        img.src = NO_COVER_IMAGE;
        img.classList.add('poster-missing');
        img.classList.add('poster-loaded');
    }
}, true);

// 横向 chip 行（播放源、线路、分组、搜索源筛选）在桌面上滚轮滚不动：
// 这些行只有横向溢出，鼠标滚轮默认只发纵向滚动，用户看不出还能横向翻。
// 鼠标悬停时把纵向滚轮转成横向滚动；行本身没有溢出就不拦，页面照常滚。
document.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.deltaY === 0) return;
    const row = event.target instanceof Element ? event.target.closest('.chip-row') : null;
    if (!row || row.scrollWidth <= row.clientWidth + 1) return;
    const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    const before = row.scrollLeft;
    row.scrollLeft = before + delta;
    if (row.scrollLeft !== before) event.preventDefault();
}, { passive: false });
