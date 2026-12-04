// UI相关函数
function toggleSettings(e) {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }
    // 阻止事件冒泡，防止触发document的点击事件
    e && e.stopPropagation();
    const panel = document.getElementById('settingsPanel');
    panel.classList.toggle('show');
}

// 改进的Toast显示函数 - 支持队列显示多个Toast
const toastQueue = [];
let isShowingToast = false;

function showToast(message, type = 'error') {
    // 首先确保toast元素存在
    let toast = document.getElementById('toast');
    let toastMessage = document.getElementById('toastMessage');
    
    // 如果toast元素不存在，创建它
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast';
        toast.className = 'fixed top-4 left-1/2 -translate-x-1/2 px-6 py-3 rounded-lg shadow-lg transform transition-all duration-300 z-50 opacity-0';
        
        toastMessage = document.createElement('p');
        toastMessage.id = 'toastMessage';
        toast.appendChild(toastMessage);
        
        document.body.appendChild(toast);
    }
    
    // 将新的toast添加到队列
    toastQueue.push({ message, type });
    
    // 如果当前没有显示中的toast，则开始显示
    if (!isShowingToast) {
        showNextToast();
    }
}

function showNextToast() {
    if (toastQueue.length === 0) {
        isShowingToast = false;
        return;
    }
    
    isShowingToast = true;
    const { message, type } = toastQueue.shift();
    
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toastMessage');
    
    const bgColors = {
        'error': 'bg-red-500',
        'success': 'bg-green-500',
        'info': 'bg-blue-500',
        'warning': 'bg-yellow-500'
    };
    
    const bgColor = bgColors[type] || bgColors.error;
    toast.className = `fixed top-4 left-1/2 -translate-x-1/2 px-6 py-3 rounded-lg shadow-lg transform transition-all duration-300 ${bgColor} text-white z-50`;
    toastMessage.textContent = message;
    
    // 显示提示
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
    
    // 3秒后自动隐藏
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(-50%) translateY(-100%)';
        
        // 等待动画完成后显示下一个toast
        setTimeout(() => {
            showNextToast();
        }, 300);
    }, 3000);
}

// 添加显示/隐藏 loading 的函数
let loadingTimeoutId = null;

function showLoading(message = '加载中...') {
    // 清除任何现有的超时
    if (loadingTimeoutId) {
        clearTimeout(loadingTimeoutId);
    }
    
    const loading = document.getElementById('loading');
    const messageEl = loading.querySelector('p');
    messageEl.textContent = message;
    loading.style.display = 'flex';
    
    // 设置30秒后自动关闭loading，防止无限loading
    loadingTimeoutId = setTimeout(() => {
        hideLoading();
        showToast('操作超时，请稍后重试', 'warning');
    }, 30000);
}

function hideLoading() {
    // 清除超时
    if (loadingTimeoutId) {
        clearTimeout(loadingTimeoutId);
        loadingTimeoutId = null;
    }
    
    const loading = document.getElementById('loading');
    loading.style.display = 'none';
}

function updateSiteStatus(isAvailable) {
    const statusEl = document.getElementById('siteStatus');
    if (isAvailable) {
        statusEl.innerHTML = '<span class="text-green-500">●</span> 可用';
    } else {
        statusEl.innerHTML = '<span class="text-red-500">●</span> 不可用';
    }
}

function closeModal() {
    document.getElementById('modal').classList.add('hidden');
    // 清除 iframe 内容
    document.getElementById('modalContent').innerHTML = '';
}

// 获取搜索历史的增强版本 - 支持新旧格式
function getSearchHistory() {
    try {
        const data = localStorage.getItem(SEARCH_HISTORY_KEY);
        if (!data) return [];
        
        const parsed = JSON.parse(data);
        
        // 检查是否是数组
        if (!Array.isArray(parsed)) return [];
        
        // 支持旧格式（字符串数组）和新格式（对象数组）
        return parsed.map(item => {
            if (typeof item === 'string') {
                return { text: item, timestamp: 0 };
            }
            return item;
        }).filter(item => item && item.text);
    } catch (e) {
        console.error('获取搜索历史出错:', e);
        return [];
    }
}

// 保存搜索历史的增强版本 - 添加时间戳和最大数量限制，现在缓存2个月
function saveSearchHistory(query) {
    if (!query || !query.trim()) return;
    
    // 清理输入，防止XSS
    query = query.trim().substring(0, 50).replace(/</g, '&lt;').replace(/>/g, '&gt;');
    
    let history = getSearchHistory();
    
    // 获取当前时间
    const now = Date.now();
    
    // 过滤掉超过2个月的记录（约60天，60*24*60*60*1000 = 5184000000毫秒）
    history = history.filter(item => 
        typeof item === 'object' && item.timestamp && (now - item.timestamp < 5184000000)
    );
    
    // 删除已存在的相同项
    history = history.filter(item => 
        typeof item === 'object' ? item.text !== query : item !== query
    );
    
    // 新项添加到开头，包含时间戳
    history.unshift({
        text: query,
        timestamp: now
    });
    
    // 限制历史记录数量
    if (history.length > MAX_HISTORY_ITEMS) {
        history = history.slice(0, MAX_HISTORY_ITEMS);
    }
    
    try {
        localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history));
    } catch (e) {
        console.error('保存搜索历史失败:', e);
        // 如果存储失败（可能是localStorage已满），尝试清理旧数据
        try {
            localStorage.removeItem(SEARCH_HISTORY_KEY);
            localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history.slice(0, 3)));
        } catch (e2) {
            console.error('再次保存搜索历史失败:', e2);
        }
    }
    
    renderSearchHistory();
}

// 渲染最近搜索历史的增强版本
function renderSearchHistory() {
    const historyContainer = document.getElementById('recentSearches');
    if (!historyContainer) return;
    
    const history = getSearchHistory();
    
    if (history.length === 0) {
        historyContainer.innerHTML = '';
        return;
    }
    
    // 创建一个包含标题和清除按钮的行
    historyContainer.innerHTML = `
        <div class="flex justify-between items-center w-full mb-2">
            <div class="text-gray-500">最近搜索:</div>
            <button id="clearHistoryBtn" class="text-gray-500 hover:text-white transition-colors" 
                    onclick="clearSearchHistory()" aria-label="清除搜索历史">
                清除搜索历史
            </button>
        </div>
    `;
    
    history.forEach(item => {
        const tag = document.createElement('button');
        tag.className = 'search-tag';
        tag.textContent = item.text;
        
        // 添加时间提示（如果有时间戳）
        if (item.timestamp) {
            const date = new Date(item.timestamp);
            tag.title = `搜索于: ${date.toLocaleString()}`;
        }
        
        tag.onclick = function() {
            document.getElementById('searchInput').value = item.text;
            search();
        };
        historyContainer.appendChild(tag);
    });
}

// 增加清除搜索历史功能
function clearSearchHistory() {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }
    try {
        localStorage.removeItem(SEARCH_HISTORY_KEY);
        renderSearchHistory();
        showToast('搜索历史已清除', 'success');
    } catch (e) {
        console.error('清除搜索历史失败:', e);
        showToast('清除搜索历史失败:', 'error');
    }
}

// 历史面板相关函数
function toggleHistory(e) {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }
    if (e) e.stopPropagation();
    
    const panel = document.getElementById('historyPanel');
    if (panel) {
        panel.classList.toggle('show');
        
        // 如果打开了历史记录面板，则加载历史数据
        if (panel.classList.contains('show')) {
            loadViewingHistory();
        }
        
        // 如果设置面板是打开的，则关闭它
        const settingsPanel = document.getElementById('settingsPanel');
        if (settingsPanel && settingsPanel.classList.contains('show')) {
            settingsPanel.classList.remove('show');
        }
    }
}

// 格式化时间戳为友好的日期时间格式
function formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    // 小于1小时，显示"X分钟前"
    if (diff < 3600000) {
        const minutes = Math.floor(diff / 60000);
        return minutes <= 0 ? '刚刚' : `${minutes}分钟前`;
    }
    
    // 小于24小时，显示"X小时前"
    if (diff < 86400000) {
        const hours = Math.floor(diff / 3600000);
        return `${hours}小时前`;
    }
    
    // 小于7天，显示"X天前"
    if (diff < 604800000) {
        const days = Math.floor(diff / 86400000);
        return `${days}天前`;
    }
    
    // 其他情况，显示完整日期
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const hour = date.getHours().toString().padStart(2, '0');
    const minute = date.getMinutes().toString().padStart(2, '0');
    
    return `${year}-${month}-${day} ${hour}:${minute}`;
}

// 获取观看历史记录
function getViewingHistory() {
    try {
        const data = localStorage.getItem('viewingHistory');
        return data ? JSON.parse(data) : [];
    } catch (e) {
        console.error('获取观看历史失败:', e);
        return [];
    }
}

// 加载观看历史并渲染
function loadViewingHistory() {
    if (typeof renderHistoryPage === 'function') renderHistoryPage();
}

// 格式化播放时间为 mm:ss 格式
function formatPlaybackTime(seconds) {
    if (!seconds || isNaN(seconds)) return '00:00';
    
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// 删除单个历史记录项
function deleteHistoryItem(encodedUrl) {
    try {
        // 解码URL
        const url = decodeURIComponent(encodedUrl);
        
        // 获取当前历史记录
        const history = getViewingHistory();
        
        // 过滤掉要删除的项
        const newHistory = history.filter(item => item.url !== url);
        
        // 保存回localStorage
        localStorage.setItem('viewingHistory', JSON.stringify(newHistory));
        
        // 重新加载历史记录显示
        loadViewingHistory();
        
        // 显示成功提示
        showToast('已删除该记录', 'success');
    } catch (e) {
        console.error('删除历史记录项失败:', e);
        showToast('删除记录失败', 'error');
    }
}

// 从历史记录播放
function playFromHistory(url, title, episodeIndex, playbackPosition = 0) {
    const history = getViewingHistory();
    const item = history.find(h => h.title === title) || {};
    const episodes = Array.isArray(item.episodes) && item.episodes.length > 0 ? item.episodes : [];
    const index = Math.max(0, parseInt(episodeIndex, 10) || 0);

    let linkParams = new URLSearchParams();
    if (url && url.includes('player.html?')) {
        linkParams = new URLSearchParams(url.split('?')[1]);
    }
    const videoUrl = item.directVideoUrl || episodes[index] || linkParams.get('url') || (url && !url.includes('player.html') ? url : '');

    // 同步来的条目只有片名和集号，本地没有可播地址：交给播放页自动找源
    if (!videoUrl) {
        if (item.needsRelink || episodes.length) {
            openPlayerForRelink(item, title, index, playbackPosition);
            return;
        }
        showToast('历史记录链接无效，请重新搜索', 'error');
        return;
    }

    localStorage.setItem('currentVideoTitle', title);
    localStorage.setItem('currentEpisodes', JSON.stringify(episodes.length ? episodes : [videoUrl]));
    localStorage.setItem('currentEpisodeNames', JSON.stringify(Array.isArray(item.episodeNames) ? item.episodeNames : []));
    localStorage.setItem('currentVideoCover', item.cover || '');
    if (item.info) localStorage.setItem('currentVideoInfo', JSON.stringify(item.info));
    else localStorage.removeItem('currentVideoInfo');

    const params = new URLSearchParams({
        url: videoUrl,
        title,
        index: String(index),
        source: item.sourceName || linkParams.get('source') || '',
        source_code: linkParams.get('source_code') || item.sourceCode || ''
    });
    if (playbackPosition > 10) params.set('position', String(Math.floor(playbackPosition)));
    showVideoPlayer(`player.html?${params.toString()}`);
}

// 同步来的条目没有可用直链，直接进播放页并标记需要找源
// 播放页会按 needsRelink 自动搜索其它源，定位到同一集并续播
function openPlayerForRelink(item, title, index, playbackPosition) {
    const info = item.info || {
        title,
        cover: item.cover || '',
        sourceName: item.sourceName || '',
        sourceCode: item.sourceCode || '',
        vodId: item.vodId || '',
        needsRelink: true
    };
    // 确保播放页知道这条记录需要重新找源
    info.needsRelink = true;

    localStorage.setItem('currentVideoTitle', title);
    localStorage.setItem('currentEpisodeIndex', String(index));
    localStorage.setItem('currentEpisodes', JSON.stringify([]));
    localStorage.setItem('currentEpisodeNames', JSON.stringify([]));
    localStorage.setItem('currentVideoCover', item.cover || '');
    localStorage.setItem('currentVideoInfo', JSON.stringify(info));

    const params = new URLSearchParams({
        title,
        index: String(index),
        relink: '1',
        source: item.sourceName || '',
        source_code: item.sourceCode || ''
    });
    if (playbackPosition > 10) params.set('position', String(Math.floor(playbackPosition)));
    showVideoPlayer(`player.html?${params.toString()}`);
}

// 添加观看历史 - 确保每个视频标题只有一条记录
function addToViewingHistory(videoInfo) {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }
    try {
        const history = getViewingHistory();
        
        // 检查是否已经存在相同标题的记录（同一视频的不同集数）
        const existingIndex = history.findIndex(item => item.title === videoInfo.title);
        if (existingIndex !== -1) {
            // 存在则更新现有记录的集数和时间戳
            const existingItem = history[existingIndex];
            existingItem.episodeIndex = videoInfo.episodeIndex;
            existingItem.timestamp = Date.now();
            
            // 确保来源信息保留
            if (videoInfo.sourceName && !existingItem.sourceName) {
                existingItem.sourceName = videoInfo.sourceName;
            }
            
            // 更新播放进度信息，仅当新进度有效且大于10秒时
            if (videoInfo.playbackPosition && videoInfo.playbackPosition > 10) {
                existingItem.playbackPosition = videoInfo.playbackPosition;
                existingItem.duration = videoInfo.duration || existingItem.duration;
            }
            
            // 更新URL，确保能够跳转到正确的集数
            existingItem.url = videoInfo.url;
            ['directVideoUrl', 'cover', 'episodeNames', 'info', 'sourceCode'].forEach(key => {
                if (videoInfo[key] !== undefined) existingItem[key] = videoInfo[key];
            });
            if (videoInfo.sourceName) existingItem.sourceName = videoInfo.sourceName;
            
            // 重要：确保episodes数据与当前视频匹配
            // 只有当videoInfo中包含有效的episodes数据时才更新
            if (videoInfo.episodes && Array.isArray(videoInfo.episodes) && videoInfo.episodes.length > 0) {
                // 如果传入的集数数据与当前保存的不同，则更新
                if (!existingItem.episodes || 
                    !Array.isArray(existingItem.episodes) || 
                    existingItem.episodes.length !== videoInfo.episodes.length) {
                    console.log(`更新 "${videoInfo.title}" 的剧集数据: ${videoInfo.episodes.length}集`);
                    existingItem.episodes = [...videoInfo.episodes]; // 使用深拷贝
                }
            }
            
            // 移到最前面
            history.splice(existingIndex, 1);
            history.unshift(existingItem);
        } else {
            // 添加新记录到最前面，确保包含剧集数据
            const newItem = {
                ...videoInfo,
                timestamp: Date.now()
            };
            
            // 确保episodes字段是一个数组
            if (videoInfo.episodes && Array.isArray(videoInfo.episodes)) {
                newItem.episodes = [...videoInfo.episodes]; // 使用深拷贝
                console.log(`保存新视频 "${videoInfo.title}" 的剧集数据: ${videoInfo.episodes.length}集`);
            } else {
                // 如果没有提供episodes，初始化为空数组
                newItem.episodes = [];
            }
            
            history.unshift(newItem);
        }
        
        // 限制历史记录数量为50条
        const maxHistoryItems = 50;
        if (history.length > maxHistoryItems) {
            history.splice(maxHistoryItems);
        }
        
        // 保存到本地存储
        localStorage.setItem('viewingHistory', JSON.stringify(history));
    } catch (e) {
        console.error('保存观看历史失败:', e);
    }
}

// 通用确认弹窗。危险操作（清缓存、清下载、删记录）统一走这里。
// 之前用「再点一次确认」的 toast 提示，车机上 toast 一闪就没了，手指容易点空，
// 表现就是「一直点、toast 一直弹、事情没做成」。
function showConfirmDialog(options) {
    const opts = options || {};
    const esc = typeof escapeHtml === 'function' ? escapeHtml : value => String(value == null ? '' : value);
    const title = esc(opts.title || '确认');
    const message = opts.message ? esc(opts.message) : '';
    const confirmText = esc(opts.confirmText || '确定');
    const cancelText = esc(opts.cancelText || '取消');
    const danger = opts.danger !== false;

    return new Promise(resolve => {
        const stale = document.getElementById('confirmDialogModal');
        if (stale) stale.remove();

        const modal = document.createElement('div');
        modal.id = 'confirmDialogModal';
        modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50';
        modal.innerHTML = `
            <div class="confirm-dialog" role="dialog" aria-modal="true" aria-label="${title}">
                <h3 class="confirm-dialog-title${danger ? ' danger' : ''}">${title}</h3>
                ${message ? `<p class="confirm-dialog-message">${message}</p>` : ''}
                <div class="confirm-dialog-actions">
                    ${opts.alert ? '' : `<button type="button" class="confirm-dialog-btn" data-confirm-cancel>${cancelText}</button>`}
                    <button type="button" class="confirm-dialog-btn${danger ? ' danger' : ' primary'}" data-confirm-ok>${confirmText}</button>
                </div>
            </div>`;

        let settled = false;
        const close = result => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKeydown);
            if (modal.parentNode) modal.parentNode.removeChild(modal);
            resolve(result);
        };
        const onKeydown = e => {
            if (e.key === 'Escape') close(false);
        };

        modal.querySelector('[data-confirm-ok]').addEventListener('click', () => close(true));
        const cancelBtn = modal.querySelector('[data-confirm-cancel]');
        if (cancelBtn) cancelBtn.addEventListener('click', () => close(false));
        modal.addEventListener('click', e => {
            if (e.target === modal) close(false);
        });
        document.addEventListener('keydown', onKeydown);
        document.body.appendChild(modal);
        (cancelBtn || modal.querySelector('[data-confirm-ok]')).focus();
    });
}

// 只有「知道了」一个按钮的提示弹窗。报错、无内容可清这类用它，
// 不再用 toast——车机上 toast 两秒就没了，容易错过
function showAlertDialog(options) {
    return showConfirmDialog(Object.assign({}, options, { alert: true }));
}

// 网络请求、清库这类耗时操作统一走这里：按钮立刻进入禁用态并转圈，
// 避免用户以为没点上而反复点击。task 抛错时恢复按钮后继续往外抛。
function withButtonBusy(button, task) {
    const el = typeof button === 'string' ? document.getElementById(button) : button;
    if (el && el.dataset.busy === '1') return Promise.resolve(undefined);
    const restore = { disabled: el ? el.disabled : false };
    if (el) {
        el.dataset.busy = '1';
        el.classList.add('is-busy');
        el.setAttribute('aria-busy', 'true');
        el.disabled = true;
    }
    return Promise.resolve()
        .then(task)
        .finally(() => {
            if (!el) return;
            delete el.dataset.busy;
            el.classList.remove('is-busy');
            el.removeAttribute('aria-busy');
            el.disabled = restore.disabled;
        });
}

// 全局加载遮罩：导入订阅、同步这类网络操作期间盖一层，鲸鱼尾巴动效 + 文案。
// 用计数支持嵌套（外层已经盖住时内层再开一次不会提前关）。
let globalLoadingCount = 0;
function showGlobalLoading(text) {
    globalLoadingCount += 1;
    let el = document.getElementById('globalLoading');
    if (!el) {
        el = document.createElement('div');
        el.id = 'globalLoading';
        el.className = 'global-loading';
        el.innerHTML = `
            <div class="global-loading-box" role="status" aria-live="polite">
                <span class="global-loading-ring" aria-hidden="true"></span>
                <img class="global-loading-whale" src="image/whale.png" alt="">
                <span class="global-loading-text"></span>
            </div>`;
        document.body.appendChild(el);
    }
    const textEl = el.querySelector('.global-loading-text');
    if (textEl) textEl.textContent = text || '加载中…';
    const whale = el.querySelector('.global-loading-whale');
    if (whale && !whale.dataset.bound) {
        whale.dataset.bound = '1';
        const mark = () => el.classList.add('whale-ready');
        if (whale.complete && whale.naturalWidth) mark();
        whale.addEventListener('load', mark);
    }
    el.classList.add('show');
}
function hideGlobalLoading() {
    globalLoadingCount = Math.max(0, globalLoadingCount - 1);
    if (globalLoadingCount > 0) return;
    const el = document.getElementById('globalLoading');
    if (el) el.classList.remove('show');
}
// 包一层耗时操作：进入显示遮罩，结束后无论成功失败都关掉
async function withGlobalLoading(task, text) {
    showGlobalLoading(text);
    try {
        return await task();
    } finally {
        hideGlobalLoading();
    }
}

// 清空观看历史
function clearViewingHistory() {
    let history = [];
    try {
        history = getViewingHistory();
    } catch (e) {
        history = [];
    }
    return showConfirmDialog({
        title: '清空观看历史',
        message: '会删掉本机全部观看记录，已同步到云端的记录也会一起删掉。',
        confirmText: '清空'
    }).then(ok => {
        if (!ok) return undefined;
        return withButtonBusy('historyClearBtn', () => {
            try {
                // 不记删除标记的话，下一轮同步会把这些记录从云端并回来
                if (typeof markSyncDeletedMany === 'function' && history.length) {
                    markSyncDeletedMany('history', history);
                }
                localStorage.removeItem('viewingHistory');
                loadViewingHistory(); // 重新加载空的历史记录
                showToast('观看历史已清空', 'success');
            } catch (e) {
                console.error('清除观看历史失败:', e);
                showToast('清除观看历史失败', 'error');
            }
            return undefined;
        });
    });
}

// 更新toggleSettings函数以处理历史面板互动
const originalToggleSettings = toggleSettings;
toggleSettings = function(e) {
    if (e) e.stopPropagation();
    
    // 原始设置面板切换逻辑
    originalToggleSettings(e);
    
    // 如果历史记录面板是打开的，则关闭它
    const historyPanel = document.getElementById('historyPanel');
    if (historyPanel && historyPanel.classList.contains('show')) {
        historyPanel.classList.remove('show');
    }
};

// 点击外部关闭历史面板
document.addEventListener('DOMContentLoaded', function() {
    document.addEventListener('click', function(e) {
        const historyPanel = document.getElementById('historyPanel');
        const historyButton = document.querySelector('button[onclick="toggleHistory(event)"]');
        
        if (historyPanel && historyButton && 
            !historyPanel.contains(e.target) && 
            !historyButton.contains(e.target) && 
            historyPanel.classList.contains('show')) {
            historyPanel.classList.remove('show');
        }
    });
});



// 清除本地存储缓存并刷新页面
function clearLocalStorage() {
    // 确保模态框在页面上只有一个实例
    let modal = document.getElementById('messageBoxModal');
    if (modal) {
        document.body.removeChild(modal);
    }

    // 创建模态框元素
    modal = document.createElement('div');
    modal.id = 'messageBoxModal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-40';

    modal.innerHTML = `
        <div class="bg-[#191919] rounded-lg p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative">
            <button id="closeBoxModal" class="absolute top-4 right-4 text-gray-400 hover:text-white text-xl">&times;</button>
            
            <h3 class="text-xl font-bold text-red-500 mb-4">警告</h3>
            
            <div class="mb-0">
                <div class="text-sm font-medium text-gray-300">确定要清除页面缓存吗？</div>
                <div class="text-sm font-medium text-gray-300 mb-4">此功能会删除你的观看记录、自定义 API 接口和 Cookie，<scan class="text-red-500 font-bold">此操作不可恢复！</scan></div>
                <div class="flex justify-end space-x-2">
                    <button id="confirmBoxModal" class="ml-2 bg-gray-600 hover:bg-gray-700 text-white px-4 py-1 rounded">确定</button>
                    <button id="cancelBoxModal" class="ml-2 bg-pink-600 hover:bg-pink-700 text-white px-4 py-1 rounded">取消</button>
                </div>
            </div>
        </div>`;

    // 添加模态框到页面
    document.body.appendChild(modal);

    // 添加事件监听器 - 关闭按钮
    document.getElementById('closeBoxModal').addEventListener('click', function () {
        document.body.removeChild(modal);
    });

    // 添加事件监听器 - 确定按钮
    document.getElementById('confirmBoxModal').addEventListener('click', function () {
        // 清除所有localStorage数据
        localStorage.clear();

        // 分片缓存存在 IndexedDB 里，localStorage.clear() 清不到，得单独清
        if (typeof segmentCacheClear === 'function') {
            segmentCacheClear().catch(() => { /* 清不掉也不该挡住后面的刷新 */ });
        }

        // 清除所有cookie
        const cookies = document.cookie.split(";");
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i];
            const eqPos = cookie.indexOf("=");
            const name = eqPos > -1 ? cookie.substr(0, eqPos).trim() : cookie.trim();
            document.cookie = name + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
        }
        
        modal.innerHTML = `
            <div class="bg-[#191919] rounded-lg p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative">
                <button id="closeBoxModal" class="absolute top-4 right-4 text-gray-400 hover:text-white text-xl">&times;</button>
                
                <h3 class="text-xl font-bold text-white mb-4">提示</h3>
                
                <div class="mb-4">
                    <div class="text-sm font-medium text-gray-300 mb-4">页面缓存和Cookie已清除，3 秒后自动刷新本页面。</div>
                </div>
            </div>`;
        setTimeout(() => {
            window.location.reload();
        }, 3000);
    });

    // 添加事件监听器 - 取消按钮
    document.getElementById('cancelBoxModal').addEventListener('click', function () {
        document.body.removeChild(modal);
    });

    // 添加事件监听器 - 点击模态框外部关闭
    modal.addEventListener('click', function (e) {
        if (e.target === modal) {
            document.body.removeChild(modal);
        }
    });
}

// 显示配置文件导入页面
function showImportBox(fun) {
    // 确保模态框在页面上只有一个实例
    let modal = document.getElementById('showImportBoxModal');
    if (modal) {
        document.body.removeChild(modal);
    }

    // 创建模态框元素
    modal = document.createElement('div');
    modal.id = 'showImportBoxModal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-40';

    modal.innerHTML = `
        <div class="bg-[#191919] rounded-lg p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative">
            <button id="closeBoxModal" class="absolute top-4 right-4 text-gray-400 hover:text-white text-xl">&times;</button>
            
            <div class="m-4">
                <div id="dropZone" class="w-full py-9 bg-[#111] rounded-2xl border border-gray-300 gap-3 grid border-dashed">
                    <div class="grid gap-1">
                        <svg class="mx-auto" width="40" height="40" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <g id="File">
                                <path id="icon" d="M31.6497 10.6056L32.2476 10.0741L31.6497 10.6056ZM28.6559 7.23757L28.058 7.76907L28.058 7.76907L28.6559 7.23757ZM26.5356 5.29253L26.2079 6.02233L26.2079 6.02233L26.5356 5.29253ZM33.1161 12.5827L32.3683 12.867V12.867L33.1161 12.5827ZM31.8692 33.5355L32.4349 34.1012L31.8692 33.5355ZM24.231 11.4836L25.0157 11.3276L24.231 11.4836ZM26.85 14.1026L26.694 14.8872L26.85 14.1026ZM11.667 20.8667C11.2252 20.8667 10.867 21.2248 10.867 21.6667C10.867 22.1085 11.2252 22.4667 11.667 22.4667V20.8667ZM25.0003 22.4667C25.4422 22.4667 25.8003 22.1085 25.8003 21.6667C25.8003 21.2248 25.4422 20.8667 25.0003 20.8667V22.4667ZM11.667 25.8667C11.2252 25.8667 10.867 26.2248 10.867 26.6667C10.867 27.1085 11.2252 27.4667 11.667 27.4667V25.8667ZM20.0003 27.4667C20.4422 27.4667 20.8003 27.1085 20.8003 26.6667C20.8003 26.2248 20.4422 25.8667 20.0003 25.8667V27.4667ZM23.3337 34.2H16.667V35.8H23.3337V34.2ZM7.46699 25V15H5.86699V25H7.46699ZM32.5337 15.0347V25H34.1337V15.0347H32.5337ZM16.667 5.8H23.6732V4.2H16.667V5.8ZM23.6732 5.8C25.2185 5.8 25.7493 5.81639 26.2079 6.02233L26.8633 4.56274C26.0191 4.18361 25.0759 4.2 23.6732 4.2V5.8ZM29.2539 6.70608C28.322 5.65771 27.7076 4.94187 26.8633 4.56274L26.2079 6.02233C26.6665 6.22826 27.0314 6.6141 28.058 7.76907L29.2539 6.70608ZM34.1337 15.0347C34.1337 13.8411 34.1458 13.0399 33.8638 12.2984L32.3683 12.867C32.5216 13.2702 32.5337 13.7221 32.5337 15.0347H34.1337ZM31.0518 11.1371C31.9238 12.1181 32.215 12.4639 32.3683 12.867L33.8638 12.2984C33.5819 11.5569 33.0406 10.9662 32.2476 10.0741L31.0518 11.1371ZM16.667 34.2C14.2874 34.2 12.5831 34.1983 11.2872 34.0241C10.0144 33.8529 9.25596 33.5287 8.69714 32.9698L7.56577 34.1012C8.47142 35.0069 9.62375 35.4148 11.074 35.6098C12.5013 35.8017 14.3326 35.8 16.667 35.8V34.2ZM5.86699 25C5.86699 27.3344 5.86529 29.1657 6.05718 30.593C6.25217 32.0432 6.66012 33.1956 7.56577 34.1012L8.69714 32.9698C8.13833 32.411 7.81405 31.6526 7.64292 30.3798C7.46869 29.0839 7.46699 27.3796 7.46699 25H5.86699ZM23.3337 35.8C25.6681 35.8 27.4993 35.8017 28.9266 35.6098C30.3769 35.4148 31.5292 35.0069 32.4349 34.1012L31.3035 32.9698C30.7447 33.5287 29.9863 33.8529 28.7134 34.0241C27.4175 34.1983 25.7133 34.2 23.3337 34.2V35.8ZM32.5337 25C32.5337 27.3796 32.532 29.0839 32.3577 30.3798C32.1866 31.6526 31.8623 32.411 31.3035 32.9698L32.4349 34.1012C33.3405 33.1956 33.7485 32.0432 33.9435 30.593C34.1354 29.1657 34.1337 27.3344 34.1337 25H32.5337ZM7.46699 15C7.46699 12.6204 7.46869 10.9161 7.64292 9.62024C7.81405 8.34738 8.13833 7.58897 8.69714 7.03015L7.56577 5.89878C6.66012 6.80443 6.25217 7.95676 6.05718 9.40704C5.86529 10.8343 5.86699 12.6656 5.86699 15H7.46699ZM16.667 4.2C14.3326 4.2 12.5013 4.1983 11.074 4.39019C9.62375 4.58518 8.47142 4.99313 7.56577 5.89878L8.69714 7.03015C9.25596 6.47133 10.0144 6.14706 11.2872 5.97592C12.5831 5.8017 14.2874 5.8 16.667 5.8V4.2ZM23.367 5V10H24.967V5H23.367ZM28.3337 14.9667H33.3337V13.3667H28.3337V14.9667ZM23.367 10C23.367 10.7361 23.3631 11.221 23.4464 11.6397L25.0157 11.3276C24.9709 11.1023 24.967 10.8128 24.967 10H23.367ZM28.3337 13.3667C27.5209 13.3667 27.2313 13.3628 27.0061 13.318L26.694 14.8872C27.1127 14.9705 27.5976 14.9667 28.3337 14.9667V13.3667ZM23.4464 11.6397C23.7726 13.2794 25.0543 14.5611 26.694 14.8872L27.0061 13.318C26.0011 13.1181 25.2156 12.3325 25.0157 11.3276L23.4464 11.6397ZM11.667 22.4667H25.0003V20.8667H11.667V22.4667ZM11.667 27.4667H20.0003V25.8667H11.667V27.4667ZM32.2476 10.0741L29.2539 6.70608L28.058 7.76907L31.0518 11.1371L32.2476 10.0741Z" fill="#DB2777" />
                            </g>
                        </svg>
                    </div>
                    <div class="grid gap-2">
                        <h4 class="text-center text-white-900 text-sm font-medium leading-snug">将配置文件拖到此处，或手动选择文件</h4>
                        <div class="flex items-center justify-center">
                            <label>
                                <input type="file" id="ChooseFile" hidden />
                                <div class="flex w-28 h-9 px-2 flex-col bg-pink-600 rounded-full shadow text-white text-xs font-semibold leading-4 items-center justify-center cursor-pointer focus:outline-none">选择文件</div>
                            </label>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;

    // 添加模态框到页面
    document.body.appendChild(modal);

    // 添加事件监听器 - 关闭按钮
    document.getElementById('closeBoxModal').addEventListener('click', function () {
        document.body.removeChild(modal);
    });

    // 添加事件监听器 - 点击模态框外部关闭
    modal.addEventListener('click', function (e) {
        if (e.target === modal) {
            document.body.removeChild(modal);
        }
    });

    // 添加事件监听器 - 拖拽文件
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('ChooseFile');

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('border-blue-500');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('border-blue-500');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        fun(e.dataTransfer.files[0]);
    });

    fileInput.addEventListener('change', (e) => {
        fun(fileInput.files[0]);
    });
}
