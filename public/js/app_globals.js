// 全局变量
// 默认勾选全部内置普通源（adult 源不默认选），源多命中率高，避免用户以为搜不到是软件问题
function defaultSelectedAPIs() {
    return Object.keys(API_SITES).filter(key => !API_SITES[key].adult);
}
let selectedAPIs = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem('selectedAPIs'));
        if (Array.isArray(saved)) return saved;
    } catch (e) { /* 坏数据回退到默认 */ }
    return defaultSelectedAPIs();
})();
let customAPIs = JSON.parse(localStorage.getItem('customAPIs') || '[]'); // 存储自定义API列表

const LEGACY_DEFAULT_SELECTED = ['tyyszy', 'xiaomaomi', 'bfzy', 'dyttzy', 'ruyi'];
// 老版本默认只选这 5 个源；没手动改过的老用户，升级成默认全选
function expandLegacyDefaultSelection() {
    if (!Array.isArray(selectedAPIs)) return;
    const current = selectedAPIs.slice().sort();
    const legacy = LEGACY_DEFAULT_SELECTED.slice().sort();
    if (current.length !== legacy.length || current.some((v, i) => v !== legacy[i])) return;
    selectedAPIs = defaultSelectedAPIs();
    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
}

// 添加当前播放的集数索引
let currentEpisodeIndex = 0;
// 添加当前视频的所有集数
let currentEpisodes = [];
// 添加当前视频的标题
let currentVideoTitle = '';
// 全局变量用于倒序状态
let episodesReversed = false;

// Note: window.currentDetailContext was removed as per previous comments in the original app.js
// If any other global variables are identified as needed during further refactoring, they can be added here.
