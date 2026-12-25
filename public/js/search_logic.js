// 搜索功能：多源并发，按源分组，结果逐个源渐进渲染

const YELLOW_TYPE_KEYWORDS = ['伦理片', '福利', '里番动漫', '门事件', '萝莉少女', '制服诱惑', '国产传媒', 'cosplay', '黑丝诱惑', '无码', '日本无码', '有码', '日本有码', 'SWAG', '网红主播', '色情片', '同性片', '福利视频', '福利片'];

const searchState = {
    token: 0,
    query: '',
    results: [],
    sources: [],
    pending: 0,
    activeSource: 'all'
};

function resolveSearchApi(apiId) {
    if (apiId.startsWith('custom_')) {
        const customApi = typeof getCustomApiInfo === 'function' ? getCustomApiInfo(apiId.replace('custom_', '')) : null;
        return customApi ? { base: customApi.url, name: customApi.name, apiUrl: customApi.url } : null;
    }
    const site = API_SITES[apiId];
    return site ? { base: site.api, name: site.name, apiUrl: undefined } : null;
}

async function fetchSearchList(url) {
    const response = await tauriInvoke('make_http_request', {
        options: {
            url,
            method: 'GET',
            headers: API_CONFIG.search.headers,
            timeout_secs: Math.floor(AGGREGATED_SEARCH_CONFIG.timeout / 1000) || 8
        }
    });
    if (!(response.status >= 200 && response.status < 300)) {
        return { list: [], pagecount: 0, error: `HTTP ${response.status}` };
    }
    try {
        const data = JSON.parse(response.body);
        if (!data || !Array.isArray(data.list)) return { list: [], pagecount: 0, error: '返回内容不是采集接口格式' };
        return { list: data.list, pagecount: data.pagecount || 1 };
    } catch (e) {
        // 采集站挂了常见表现：301 到首页、返回 HTML 拦截页、返回空
        return { list: [], pagecount: 0, error: '返回的不是 JSON' };
    }
}

function filterSearchItems(items) {
    if (localStorage.getItem('yellowFilterEnabled') !== 'true') return items;
    return items.filter(item => !YELLOW_TYPE_KEYWORDS.some(keyword => (item.type_name || '').includes(keyword)));
}

async function searchSingleSource(apiId, query, token) {
    const api = resolveSearchApi(apiId);
    if (!api) return;
    const tag = item => ({ ...item, source_name: api.name, source_code: apiId, api_url: api.apiUrl });
    try {
        const first = await fetchSearchList(api.base + API_CONFIG.search.path + encodeURIComponent(query));
        if (token !== searchState.token) return;
        if (first.error) {
            markSourceFailed(apiId, api.name, first.error);
            return;
        }
        appendSearchResults(apiId, api.name, filterSearchItems(first.list.map(tag)));

        const extraPages = Math.min(first.pagecount, API_CONFIG.search.maxPages) - 1;
        if (extraPages > 0) {
            const pages = await Promise.all(Array.from({ length: extraPages }, (_, i) => {
                const url = api.base + API_CONFIG.search.pagePath
                    .replace('{query}', encodeURIComponent(query))
                    .replace('{page}', i + 2);
                return fetchSearchList(url);
            }));
            if (token !== searchState.token) return;
            const pageError = pages.find(page => page.error);
            // 第一页没结果、翻页全失败：按源失败处理，别让用户以为这部片不存在
            if (pageError && first.list.length === 0 && pages.every(page => page.error)) {
                markSourceFailed(apiId, api.name, pageError.error);
                return;
            }
            if (pageError) console.warn(`API ${apiId} 部分分页失败:`, pageError.error);
            appendSearchResults(apiId, api.name, filterSearchItems(pages.flatMap(page => (page.list || []).map(tag))));
        }
    } catch (error) {
        if (token !== searchState.token) return;
        // Tauri 的 make_http_request 失败返回 { error, details } 对象，String() 会变成 [object Object]
        const message = error && error.message ? error.message
            : (error && error.error ? (error.details ? `${error.error}：${error.details}` : error.error) : '请求失败');
        markSourceFailed(apiId, api.name, /timeout|超时/i.test(message) ? '超时' : message);
        console.warn(`API ${apiId} 搜索失败:`, message);
    }
}

// 记录失败源：chips 上标出来，状态行说明原因，不再静默空结果
function markSourceFailed(sourceCode, sourceName, reason) {
    let source = searchState.sources.find(s => s.code === sourceCode);
    if (!source) {
        source = { code: sourceCode, name: sourceName, count: 0 };
        searchState.sources.push(source);
    }
    source.failed = true;
    source.reason = reason;
}

function appendSearchResults(sourceCode, sourceName, items) {
    if (!items.length) return;
    // 采集站搜不到时经常塞一堆热门/不相关的片子（足球赛、综艺之类），这里只留标题里
    // 真正包含关键词的结果，否则用户搜「可能的爱」会看到一整屏无关内容。
    const queryKey = normalizeVodTitle(searchState.query);
    // 用「以关键词开头」而不是 includes：「不可能的爱」里也含「可能的爱」，但它是另一部片
    const relevant = queryKey
        ? items.filter(item => searchTitleMatches(item.vod_name))
        : items;
    if (!relevant.length) return;
    let source = searchState.sources.find(s => s.code === sourceCode);
    if (!source) {
        source = { code: sourceCode, name: sourceName, count: 0 };
        searchState.sources.push(source);
    }
    source.count += relevant.length;
    searchState.results.push(...relevant);
    renderSearchResults();
}

// 搜索词是纯字母/数字时，也按拼音首字母匹配（lbxx → 蜡笔小新）；中文关键词仍走原名包含
function searchQueryLetters() {
    const raw = String(searchState.query || '').trim();
    return /^[a-z0-9]+$/i.test(raw) ? raw.toLowerCase() : '';
}

function searchTitleMatches(vodName) {
    const titleKey = normalizeVodTitle(vodName);
    const queryKey = normalizeVodTitle(searchState.query);
    if (queryKey && titleKey.startsWith(queryKey)) return true;
    const letters = searchQueryLetters();
    if (!letters || typeof PinyinInitials === 'undefined') return false;
    return PinyinInitials.matches(vodName, letters);
}

function searchRelevance(item) {
    const rawQuery = String(searchState.query || '').trim();
    const name = (item.vod_name || '').trim();
    const letters = searchQueryLetters();
    if (letters && typeof PinyinInitials !== 'undefined') {
        const initials = PinyinInitials.of(name);
        if (initials === letters) return 0;
        if (initials.startsWith(letters)) return 1;
        if (initials.includes(letters)) return 2;
        if (normalizeVodTitle(name).startsWith(letters)) return 1;
        return 3;
    }
    if (name === rawQuery) return 0;
    if (name.startsWith(rawQuery)) return 1;
    if (name.includes(rawQuery)) return 2;
    return 3;
}

function normalizeVodTitle(name) {
    return String(name || '').replace(/[\s\p{P}]/gu, '').toLowerCase();
}

// 同名合并，每个源只取一条；同一个源里的重名条目单独成卡
function groupSearchResults(items) {
    const groups = [];
    const byTitle = new Map();
    items.forEach(item => {
        const key = normalizeVodTitle(item.vod_name);
        const group = key ? byTitle.get(key) : null;
        if (group && !group.some(other => other.source_code === item.source_code)) {
            group.push(item);
            return;
        }
        const fresh = [item];
        groups.push(fresh);
        if (key && !group) byTitle.set(key, fresh);
    });
    return groups;
}

function openSearchGroup(key, title) {
    const group = groupSearchResults(searchState.results).find(items => items.length > 1 && normalizeVodTitle(items[0].vod_name) === key);
    if (!group) return;
    showDetailSources(group.map(item => ({ id: item.vod_id, sourceCode: item.source_code })), title);
}

function renderSearchResults() {
    const resultsDiv = document.getElementById('results');
    const chips = document.getElementById('searchSourceChips');
    const count = document.getElementById('searchResultsCount');
    const status = document.getElementById('searchStatus');
    if (!resultsDiv) return;

    const groupCount = groupSearchResults(searchState.results).length;
    if (count) count.textContent = groupCount;
    if (status) {
        const failed = searchState.sources.filter(s => s.failed);
        if (searchState.pending > 0) {
            status.textContent = `正在搜索，还剩 ${searchState.pending} 个源…`;
            status.classList.remove('failed');
        } else if (failed.length) {
            // 手机上平铺 17 条失败原因会占半屏，这里只报个数，点开再看明细
            status.textContent = `${failed.length} 个源失败，点这里看原因`;
            status.classList.add('failed');
        } else {
            status.textContent = '';
            status.classList.remove('failed');
        }
    }

    if (chips) {
        const all = `<button type="button" class="chip ${searchState.activeSource === 'all' ? 'active' : ''}" data-source="all">全部 ${groupCount}</button>`;
        chips.innerHTML = all + searchState.sources.map(s =>
            `<button type="button" class="chip ${searchState.activeSource === s.code ? 'active' : ''}${s.failed ? ' chip-failed' : ''}" data-source="${escapeHtml(s.code)}" title="${s.failed ? escapeHtml('该源本次搜索失败：' + (s.reason || '未知原因')) : ''}">${escapeHtml(s.name)} ${s.failed ? '失效' : s.count}</button>`
        ).join('');
        chips.classList.toggle('hidden', searchState.sources.length === 0);
    }

    const visible = searchState.activeSource === 'all'
        ? searchState.results
        : searchState.results.filter(item => item.source_code === searchState.activeSource);

    if (visible.length === 0) {
        const failed = searchState.sources.filter(s => s.failed);
        if (searchState.pending > 0) {
            resultsDiv.innerHTML = skeletonCardsHtml(12);
        } else if (failed.length && failed.length === searchState.sources.length) {
            // 全部源都失败时不能说「没有找到」，那会让用户以为片源不存在
            resultsDiv.innerHTML = `<div class="empty-state">
                    <p>所有数据源都没有返回结果</p>
                    <span>${failed.length} 个源请求失败，点上方「${failed.length} 个源失败」可以看每个源的原因</span>
                    <span>源站可能换了域名或临时不可用，可在设置里换一批源</span>
               </div>`;
        } else {
            resultsDiv.innerHTML = `<div class="empty-state">
                    <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5" stroke-linecap="round"/></svg>
                    <p>没有找到「${escapeHtml(searchState.query)}」相关的结果</p>
                    <span>换个关键词，或在设置里多勾选几个数据源试试</span>
               </div>`;
        }
        return;
    }

    if (searchState.activeSource === 'all') {
        const groups = groupSearchResults(visible).sort((a, b) => searchRelevance(a[0]) - searchRelevance(b[0]));
        resultsDiv.innerHTML = groups.map(group =>
            group.length > 1 ? vodGroupCardHtml(group, normalizeVodTitle(group[0].vod_name)) : vodCardHtml(group[0], { showSource: true })
        ).join('');
        return;
    }
    const sorted = [...visible].sort((a, b) => searchRelevance(a) - searchRelevance(b));
    resultsDiv.innerHTML = sorted.map(item => vodCardHtml(item)).join('');
}

async function search(queryOverride) {
    if (window.isPasswordProtected && window.isPasswordVerified && window.isPasswordProtected() && !window.isPasswordVerified()) {
        if (typeof showPasswordModal === 'function') showPasswordModal();
        return;
    }
    const input = document.getElementById('searchInput');
    if (typeof queryOverride === 'string' && input) input.value = queryOverride;
    const query = (input ? input.value : '').trim();

    if (!query) {
        showToast('请输入搜索内容', 'info');
        return;
    }
    if (selectedAPIs.length === 0) {
        showToast('请至少选择一个数据源', 'warning');
        return;
    }
    if (input) input.blur();

    saveSearchHistory(query);
    if (typeof updateSearchRoute === 'function') updateSearchRoute(query);

    const token = ++searchState.token;
    Object.assign(searchState, { query, results: [], sources: [], pending: selectedAPIs.length, activeSource: 'all' });

    document.getElementById('resultsArea')?.classList.remove('hidden');
    document.getElementById('searchIdle')?.classList.add('hidden');
    renderSearchResults();

    await Promise.all(selectedAPIs.map(apiId =>
        searchSingleSource(apiId, query, token).finally(() => {
            if (token !== searchState.token) return;
            searchState.pending--;
            renderSearchResults();
        })
    ));
    if (token === searchState.token && typeof saveSearchCache === 'function') saveSearchCache();
}

function setupSearchResultEvents() {
    const statusEl = document.getElementById('searchStatus');
    if (statusEl) {
        statusEl.addEventListener('click', () => {
            const failed = searchState.sources.filter(s => s.failed);
            if (failed.length === 0) return;
            const lines = failed.map(s => `${s.name}：${s.reason || '未知原因'}`).join('\n');
            if (typeof showAlertDialog === 'function') {
                showAlertDialog({ title: `${failed.length} 个源失败`, message: lines });
            } else if (typeof showToast === 'function') {
                showToast(`${failed.length} 个源失败`, 'error');
            }
        });
    }
    const chips = document.getElementById('searchSourceChips');
    if (chips) {
        chips.addEventListener('click', (e) => {
            const chip = e.target.closest('[data-source]');
            if (!chip) return;
            searchState.activeSource = chip.dataset.source;
            renderSearchResults();
        });
    }
}

function resetSearchResults() {
    searchState.token++;
    Object.assign(searchState, { query: '', results: [], sources: [], pending: 0, activeSource: 'all' });
    const resultsDiv = document.getElementById('results');
    if (resultsDiv) resultsDiv.innerHTML = '';
    document.getElementById('resultsArea')?.classList.add('hidden');
    document.getElementById('searchIdle')?.classList.remove('hidden');
}
