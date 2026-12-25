// App shell: hash routing (#home[/channel], #search?q=, #list/<row>, #history[/fav], #settings),
// navigation, global card clicks and per-route scroll restore.

const SHELL_PAGES = ['home', 'search', 'list', 'history', 'settings'];
const SCROLL_STORE_KEY = 'shellScrollPositions';

const shellState = {
    routeKey: '',
    navStack: [],
    replacing: false,
    initialized: false
};

function parseRoute(hash = window.location.hash) {
    const raw = decodeURI(hash.replace(/^#/, '')) || 'home';
    const [path, query = ''] = raw.split('?');
    const parts = path.split('/');
    const page = SHELL_PAGES.includes(parts[0]) ? parts[0] : 'home';
    return { page, sub: parts[1] || '', params: new URLSearchParams(query), key: raw };
}

function readScrollStore() {
    try { return JSON.parse(sessionStorage.getItem(SCROLL_STORE_KEY) || '{}'); } catch (e) { return {}; }
}

function saveScrollPosition() {
    if (!shellState.routeKey) return;
    const store = readScrollStore();
    store[shellState.routeKey] = window.scrollY;
    try { sessionStorage.setItem(SCROLL_STORE_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
}

function restoreScrollPosition(key) {
    const y = readScrollStore()[key] || 0;
    window.scrollTo(0, y);
    if (y > 0) {
        setTimeout(() => window.scrollTo(0, y), 300);
        setTimeout(() => window.scrollTo(0, y), 900);
    }
}

function renderRoute() {
    const route = parseRoute();
    saveScrollPosition();
    shellState.routeKey = route.key;

    SHELL_PAGES.forEach(page => {
        document.getElementById(`page-${page}`)?.classList.toggle('hidden', page !== route.page);
    });
    const navPage = route.page === 'list' ? 'home' : route.page;
    document.querySelectorAll('#bottomNav .nav-item, #sideRail .nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.page === navPage);
    });
    updateTopNav(route);
    if (route.page !== 'home' && typeof stopBannerTimer === 'function') stopBannerTimer();

    switch (route.page) {
        case 'home':
            initHomeFeed();
            showHomeChannel(route.sub || 'recommend');
            break;
        case 'search':
            enterSearchPage(route.params.get('q') || '');
            break;
        case 'list':
            showListPage(route.sub);
            break;
        case 'history':
            showMineTab(route.sub === 'fav' ? 'fav' : route.sub === 'dl' ? 'dl' : 'history');
            break;
    }
    restoreScrollPosition(route.key);
}

function enterSearchPage(query) {
    const input = document.getElementById('searchInput');
    renderSearchHistory();
    loadHotSearch();
    if (query) {
        if (input) input.value = query;
        updateSearchClearButton();
        if (query !== searchState.query && !restoreSearchCache(query)) search(query);
        return;
    }
    if (searchState.query) {
        // 从别的页面切回来：保留上一次的搜索结果和输入，不重搜（重搜要再打一遍所有源）
        if (input) {
            input.value = searchState.query;
            updateSearchClearButton();
        }
        showSearchResultsView();
        return;
    }
    if (input) {
        input.value = '';
        updateSearchClearButton();
        if (shellState.initialized) setTimeout(() => input.focus(), 50);
    }
}

function updateSearchRoute(query) {
    const target = `#search?q=${encodeURIComponent(query)}`;
    if (window.location.hash === target) return;
    if (parseRoute().page === 'search') {
        history.replaceState(history.state, '', target);
        shellState.routeKey = parseRoute(target).key;
        shellState.navStack[shellState.navStack.length - 1] = target;
    } else {
        window.location.hash = target;
    }
}

function replaceHash(target) {
    if (window.location.hash === target) return;
    shellState.replacing = true;
    window.location.replace(target);
}

function onHashChange() {
    const hash = window.location.hash || '#home';
    const stack = shellState.navStack;
    if (shellState.replacing) {
        shellState.replacing = false;
        stack[stack.length - 1] = hash;
    } else if (stack.length > 1 && stack[stack.length - 2] === hash) {
        stack.pop();
    } else if (stack[stack.length - 1] !== hash) {
        stack.push(hash);
    }
    renderRoute();
}

function goBackInApp() {
    if (shellState.navStack.length > 1) history.back();
    else replaceHash('#home');
}

function navigateToPage(page) {
    const current = parseRoute();
    const target = `#${page}`;
    if (current.page === page && (page !== 'home' || !current.sub)) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }
    if (page === 'home') {
        const stack = shellState.navStack;
        const prev = stack[stack.length - 2];
        if (prev && parseRoute(prev).page === 'home') history.back();
        else replaceHash(target);
        return;
    }
    // Tabs other than home replace each other so Back always returns to home first.
    if (current.page === 'home') window.location.hash = target;
    else replaceHash(target);
}

function updateSearchClearButton() {
    const input = document.getElementById('searchInput');
    document.getElementById('searchClearBtn')?.classList.toggle('hidden', !(input && input.value));
}

function saveSearchCache() {
    try {
        const keep = ['vod_id', 'vod_name', 'vod_pic', 'vod_remarks', 'type_name', 'vod_year', 'source_name', 'source_code', 'api_url'];
        const results = searchState.results.map(item => Object.fromEntries(keep.map(k => [k, item[k]])));
        sessionStorage.setItem('searchCache', JSON.stringify({ query: searchState.query, results, sources: searchState.sources }));
    } catch (e) { /* quota exceeded: skip caching */ }
}

// 把结果区切到「有结果」的状态：缓存恢复和切回搜索页走同一段，避免两处逻辑漂移
function showSearchResultsView() {
    document.getElementById('resultsArea')?.classList.remove('hidden');
    document.getElementById('searchIdle')?.classList.add('hidden');
    renderSearchResults();
}

function restoreSearchCache(query) {
    try {
        const cache = JSON.parse(sessionStorage.getItem('searchCache') || 'null');
        if (!cache || cache.query !== query || !Array.isArray(cache.results)) return false;
        searchState.token++;
        // 缓存里恢复的源状态是上一次的，失败标记不能带过来（否则会提示「源失败」但其实没重新搜）
        const sources = (cache.sources || []).map(s => ({ code: s.code, name: s.name, count: s.count || 0 }));
        Object.assign(searchState, { query, results: cache.results, sources, pending: 0, activeSource: 'all' });
        showSearchResultsView();
        return true;
    } catch (e) {
        return false;
    }
}

function setupShellEvents() {
    document.querySelectorAll('#bottomNav .nav-item, #sideRail .nav-item').forEach(item => {
        item.addEventListener('click', () => navigateToPage(item.dataset.page));
    });
    initTopNav();

    document.addEventListener('click', (e) => {
        const card = e.target.closest('[data-card]');
        if (card) {
            if (card.dataset.card === 'douban') {
                window.location.hash = `#search?q=${encodeURIComponent(card.dataset.title || '')}`;
            } else if (card.dataset.card === 'vod') {
                showDetails(card.dataset.id, card.dataset.title, card.dataset.source);
            } else if (card.dataset.card === 'vodgroup') {
                openSearchGroup(card.dataset.key, card.dataset.title);
            }
            return;
        }
        const go = e.target.closest('[data-go]');
        if (go) { window.location.hash = `#${go.dataset.go}`; return; }
        if (e.target.closest('[data-back]')) { goBackInApp(); return; }
        const hot = e.target.closest('[data-hot]');
        if (hot) search(hot.dataset.hot);
    });

    const input = document.getElementById('searchInput');
    input?.addEventListener('input', updateSearchClearButton);
    document.getElementById('searchClearBtn')?.addEventListener('click', () => {
        if (!input) return;
        input.value = '';
        updateSearchClearButton();
        // 清空输入框就回到空闲态，避免旧结果和空输入框对不上
        if (typeof resetSearchResults === 'function') resetSearchResults();
        input.focus();
    });

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('pagehide', saveScrollPosition);
}

function initAppShell() {
    if (history.state && history.state.sheet) history.replaceState(null, '');
    setupShellEvents();
    setupDetailSheet();
    setupSearchResultEvents();
    shellState.navStack = [window.location.hash || '#home'];
    renderRoute();
    shellState.initialized = true;
}

// ============ 大屏顶部横向导航（≥960px 显示，手机端 CSS 隐藏） ============

function renderTopNav() {
    const links = document.getElementById('topNavLinks');
    if (!links || links.dataset.ready) return;
    const channels = typeof HOME_CHANNELS !== 'undefined' ? HOME_CHANNELS : [{ key: 'recommend', label: '推荐' }];
    links.innerHTML = channels.map(c =>
        `<button type="button" data-top-channel="${c.key}">${c.label === '推荐' ? '首页' : c.label}</button>`
    ).join('') + '<button type="button" data-top-page="history">我的</button>';
    links.dataset.ready = '1';
}

function updateTopNav(route) {
    renderTopNav();
    const links = document.getElementById('topNavLinks');
    if (links) {
        links.querySelectorAll('button').forEach(btn => {
            let active = false;
            if (btn.dataset.topChannel) {
                active = route.page === 'home' && (route.sub || 'recommend') === btn.dataset.topChannel;
            } else if (btn.dataset.topPage) {
                active = route.page === btn.dataset.topPage;
            }
            btn.classList.toggle('active', active);
        });
    }
    const settingsBtn = document.querySelector('[data-top-settings]');
    if (settingsBtn) settingsBtn.classList.toggle('active', route.page === 'settings');
    const topInput = document.getElementById('topSearchInput');
    if (topInput) {
        if (route.page === 'search') topInput.value = route.params.get('q') || '';
        else if (document.activeElement !== topInput) topInput.value = '';
    }
}

function initTopNav() {
    renderTopNav();
    const links = document.getElementById('topNavLinks');
    links?.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.topChannel) {
            const key = btn.dataset.topChannel;
            replaceHash(key === 'recommend' ? '#home' : `#home/${key}`);
        } else if (btn.dataset.topPage) {
            navigateToPage(btn.dataset.topPage);
        }
    });
    document.querySelector('[data-top-settings]')?.addEventListener('click', () => navigateToPage('settings'));
    const topInput = document.getElementById('topSearchInput');
    topInput?.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const q = topInput.value.trim();
        if (!q) return;
        window.location.hash = `#search?q=${encodeURIComponent(q)}`;
        topInput.blur();
    });
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
        // Ctrl+K 只给大屏（桌面 / 平板横屏）用，手机上没意义
        if (!window.matchMedia || !window.matchMedia('(min-width: 960px)').matches) return;
        e.preventDefault();
        topInput?.focus();
        topInput?.select();
    });
}
