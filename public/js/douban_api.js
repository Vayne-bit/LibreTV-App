// This file will handle all interactions with the Douban API.
// Functions to be moved here include:
// - fetchDoubanData
// - fetchDoubanTags (or its equivalent using the new API)
// - New functions to construct URLs and fetch data from the new Douban filter API (/j/new_search_subjects)

console.log('douban_api.js loaded');

const DOUBAN_API_CACHE_DURATION_MS = 30 * 60 * 1000;
const DOUBAN_API_STALE_MAX_MS = 24 * 60 * 60 * 1000;
const DOUBAN_API_CACHE_PREFIX = 'douban_cache_v1:';
const DOUBAN_API_CACHE_MAX_ENTRIES = 80;
const DOUBAN_API_MAX_RETRIES = 2;
const INITIAL_RETRY_DELAY_MS = 1000;
const MAX_SINGLE_RETRY_DELAY_MS = 4000;

// Correct API base URL for the new search subjects endpoint.
const DOUBAN_NEW_SEARCH_API_BASE = 'https://movie.douban.com/j/new_search_subjects';

const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Mobile Safari/537.36'
];

function getRandomUserAgent() {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

// Fetches data from the Douban Top List Chart API.
// genreName: e.g., "剧情", "喜剧"
// params: { start: 0, limit: 20, interval_id: '100:90', action: '' }
async function fetchDoubanChartTopList(genreName, params = {}) {
    const genreId = DOUBAN_CHART_GENRE_IDS[genreName];
    if (typeof genreId === 'undefined') {
        console.error(`[Douban API] Unknown genre name for chart: ${genreName}`);
        return { subjects: [], error: { msg: `Unknown genre name: ${genreName}` } };
    }

    const queryParams = new URLSearchParams();
    queryParams.append('type', genreId);
    queryParams.append('interval_id', params.interval_id || '100:90'); // Default interval_id
    queryParams.append('action', params.action || ''); // Default action
    queryParams.append('start', params.start || 0);
    queryParams.append('limit', params.limit || 20);

    const urlToFetch = `https://movie.douban.com/j/chart/top_list?${queryParams.toString()}`;
    
    console.log(`[Douban API] Fetching chart top list for genre "${genreName}" (ID: ${genreId}): ${urlToFetch}`);
    // The chart API returns an array directly, fetchDoubanData needs to handle this.
    // We'll adapt the response in fetchDoubanData or handle it here.
    // For now, let's assume fetchDoubanData can be adapted or we adapt its output.
    const rawData = await fetchDoubanData(urlToFetch);

    // Adapt the response: The chart API returns an array directly.
    // Our existing UI components expect an object with a 'subjects' key.
    if (Array.isArray(rawData)) {
        return { subjects: rawData };
    } else if (rawData && Array.isArray(rawData.subjects)) { // Already in expected format (e.g. from cache or error)
        return rawData;
    } else if (rawData && rawData.error) { // Error object from fetchDoubanData
        return { subjects: [], error: rawData.error };
    }
    // If rawData is something else (e.g. unexpected format from API or error not caught by fetchDoubanData)
    console.warn(`[Douban API] Unexpected data format from chart top list for ${genreName}:`, rawData);
    return { subjects: [] };
}


// Fetches data using the new Douban search API structure.
// params can be an object like { sort, range, tags, start, genres, countries }
// OR it can be an object { urlToFetch: 'full_url_to_new_api_endpoint' } if URL is pre-constructed.
async function fetchNewDoubanSearch(params = {}) {
    let urlToFetch;
    if (params.urlToFetch) {
        urlToFetch = params.urlToFetch;
    } else {
        const queryParams = new URLSearchParams();
        if (params.sort) queryParams.append('sort', params.sort);
        if (params.range) queryParams.append('range', params.range);
        if (params.tags) queryParams.append('tags', params.tags);
        if (params.start) queryParams.append('start', params.start);
        if (params.genres) queryParams.append('genres', params.genres);
        if (params.countries) queryParams.append('countries', params.countries);
        // Ensure page_limit and page_start are not accidentally passed if old param names are used
        // The new API uses 'range' and 'start'.
        urlToFetch = `${DOUBAN_NEW_SEARCH_API_BASE}?${queryParams.toString()}`;
    }
    
    console.log(`[Douban API] Fetching new search subjects: ${urlToFetch}`);
    return fetchDoubanData(urlToFetch); // Use the common fetchDoubanData for the actual request
}

const doubanInflightRequests = new Map();

function readDoubanCache(url) {
    try {
        const item = JSON.parse(localStorage.getItem(DOUBAN_API_CACHE_PREFIX + url) || 'null');
        return item && item.timestamp && item.data ? item : null;
    } catch (e) {
        return null;
    }
}

function pruneDoubanCache(maxEntries) {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(DOUBAN_API_CACHE_PREFIX)) keys.push(key);
    }
    if (keys.length <= maxEntries) return;
    const entries = keys.map(key => {
        let timestamp = 0;
        try { timestamp = JSON.parse(localStorage.getItem(key)).timestamp || 0; } catch (e) { /* corrupted entry sorts first */ }
        return { key, timestamp };
    });
    entries.sort((a, b) => a.timestamp - b.timestamp);
    entries.slice(0, entries.length - maxEntries).forEach(entry => localStorage.removeItem(entry.key));
}

function writeDoubanCache(url, data) {
    const value = JSON.stringify({ timestamp: Date.now(), data });
    try {
        localStorage.setItem(DOUBAN_API_CACHE_PREFIX + url, value);
        pruneDoubanCache(DOUBAN_API_CACHE_MAX_ENTRIES);
    } catch (e) {
        // Storage full: drop the whole Douban cache so history and settings keep working.
        pruneDoubanCache(0);
    }
}

// Common function to fetch data from Douban, used by both old and new API calls.
function fetchDoubanData(url) {
    const cached = readDoubanCache(url);
    if (cached && Date.now() - cached.timestamp < DOUBAN_API_CACHE_DURATION_MS) return Promise.resolve(cached.data);
    if (doubanInflightRequests.has(url)) return doubanInflightRequests.get(url);
    const request = requestDoubanData(url, cached).finally(() => doubanInflightRequests.delete(url));
    doubanInflightRequests.set(url, request);
    return request;
}

async function requestDoubanData(url, cached) {
    const fallback = (error) => {
        if (cached && Date.now() - cached.timestamp < DOUBAN_API_STALE_MAX_MS) return cached.data;
        return url.includes('search_tags') ? { tags: [], error } : { subjects: [], error };
    };
    if (!isTauriApp()) return fallback({ msg: 'Tauri API unavailable' });

    let lastError = null;
    for (let attempt = 0; attempt <= DOUBAN_API_MAX_RETRIES; attempt++) {
        if (attempt > 0) {
            const delay = Math.min(INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1), MAX_SINGLE_RETRY_DELAY_MS);
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        let response;
        try {
            response = await tauriInvoke('make_http_request', {
                options: {
                    url,
                    method: 'GET',
                    headers: {
                        'User-Agent': getRandomUserAgent(),
                        'Referer': 'https://movie.douban.com/',
                        'Accept': 'application/json, text/plain, */*',
                        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    timeout_secs: 15
                }
            });
        } catch (error) {
            lastError = { msg: error && error.error ? error.error : String(error) };
            continue;
        }

        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            return fallback({ msg: `HTTP ${response.status}` });
        }
        if (!(response.status >= 200 && response.status < 300)) {
            lastError = { msg: `HTTP ${response.status}` };
            continue;
        }

        let jsonData;
        try {
            jsonData = JSON.parse(response.body);
        } catch (e) {
            return fallback({ msg: 'Invalid JSON from Douban' });
        }
        if (url.startsWith(DOUBAN_NEW_SEARCH_API_BASE) && Array.isArray(jsonData.data) && typeof jsonData.subjects === 'undefined') {
            jsonData = { subjects: jsonData.data };
        }
        if (jsonData.msg && String(jsonData.msg).includes('检测到有异常请求')) {
            lastError = jsonData;
            continue;
        }

        const hasData = typeof jsonData.subjects !== 'undefined' ||
            typeof jsonData.tags !== 'undefined' ||
            (url.startsWith('https://movie.douban.com/j/chart/top_list') && Array.isArray(jsonData));
        if (!hasData) return fallback();

        writeDoubanCache(url, jsonData);
        return jsonData;
    }
    return fallback(lastError || { msg: 'All retries failed.' });
}

// Depends on: fetchDoubanData (now in this file)
// Globals that will be in douban_logic.js: movieTags, defaultMovieTags, tvTags, defaultTvTags, doubanMovieTvCurrentSwitch
// UI function: renderDoubanTags (from douban_ui.js)
function fetchDoubanTags() {
    const movieTagsTarget = `https://movie.douban.com/j/search_tags?type=movie`;
    fetchDoubanData(movieTagsTarget)
        .then(data => {
            // These globals will be managed by douban_logic.js
            if (typeof movieTags !== 'undefined') {
                movieTags = (data && data.tags && Array.isArray(data.tags)) ? data.tags : [...defaultMovieTags];
                if (doubanMovieTvCurrentSwitch === 'movie' && typeof renderDoubanTags === 'function') renderDoubanTags();
            }
        })
        .catch(error => {
            console.error("获取豆瓣电影标签失败：", error);
            if (typeof movieTags !== 'undefined') {
                movieTags = [...defaultMovieTags]; 
                if (doubanMovieTvCurrentSwitch === 'movie' && typeof renderDoubanTags === 'function') renderDoubanTags();
            }
        });

    const tvTagsTarget = `https://movie.douban.com/j/search_tags?type=tv`;
    fetchDoubanData(tvTagsTarget)
       .then(data => {
            if (typeof tvTags !== 'undefined') {
                tvTags = (data && data.tags && Array.isArray(data.tags)) ? data.tags : [...defaultTvTags];
                if (doubanMovieTvCurrentSwitch === 'tv' && typeof renderDoubanTags === 'function') renderDoubanTags();
            }
        })
       .catch(error => {
            console.error("获取豆瓣电视剧标签失败：", error);
            if (typeof tvTags !== 'undefined') {
                tvTags = [...defaultTvTags]; 
                if (doubanMovieTvCurrentSwitch === 'tv' && typeof renderDoubanTags === 'function') renderDoubanTags();
            }
        });
}

// ===== 豆瓣详情（rexxar v2）：评分 / 简介 / 导演 / 主演 =====
// 采集站条目没有豆瓣 ID，只能按片名 + 年份在豆瓣搜索里匹配最像的条目；拿不到就返回 null，由调用方回退采集站字段。
const DOUBAN_REXXAR_BASE = 'https://m.douban.com/rexxar/api/v2';
const DOUBAN_DETAIL_CACHE_PREFIX = 'douban_detail_v2:';
const DOUBAN_DETAIL_TTL_MS = 24 * 60 * 60 * 1000;
const DOUBAN_MATCH_CACHE_PREFIX = 'douban_match_v2:';
const DOUBAN_MATCH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DOUBAN_REXXAR_UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Mobile Safari/537.36';
const doubanDetailInflight = new Map();

function readDoubanJsonCache(prefix, key, ttlMs) {
    try {
        const item = JSON.parse(localStorage.getItem(prefix + key) || 'null');
        if (item && item.timestamp && Date.now() - item.timestamp < ttlMs) return item.data;
    } catch (e) { /* ignore corrupted cache */ }
    return null;
}

function writeDoubanJsonCache(prefix, key, data) {
    try {
        localStorage.setItem(prefix + key, JSON.stringify({ timestamp: Date.now(), data }));
    } catch (e) {
        // 存储满了就放弃缓存，不阻塞详情展示
    }
}

function normalizeDoubanName(name) {
    return String(name || '').replace(/[\s\p{P}]/gu, '').toLowerCase();
}

function normalizeDoubanDetail(json, kind) {
    if (!json || !json.title) return null;
    const rating = json.rating || {};
    const rate = Number(rating.value);
    const pickNames = list => (Array.isArray(list) ? list : []).map(item => item && item.name).filter(Boolean);
    return {
        id: String(json.id || ''),
        kind: json.type || json.subtype || kind,
        title: String(json.title),
        originalTitle: json.original_title || '',
        year: String(json.year || ''),
        rate: Number.isFinite(rate) && rate > 0 ? rate : 0,
        ratingCount: Number(rating.count) || 0,
        genres: Array.isArray(json.genres) ? json.genres.filter(Boolean) : [],
        countries: Array.isArray(json.countries) ? json.countries.filter(Boolean) : [],
        durations: Array.isArray(json.durations) ? json.durations.filter(Boolean) : [],
        intro: String(json.intro || '').trim(),
        directors: pickNames(json.directors),
        actors: pickNames(json.actors),
        cover: json.cover_url || (json.pic && (json.pic.large || json.pic.normal)) || '',
        episodesCount: Number(json.episodes_count) || 0,
        aka: Array.isArray(json.aka) ? json.aka.filter(Boolean) : [],
        languages: Array.isArray(json.languages) ? json.languages.filter(Boolean) : [],
        pubdate: Array.isArray(json.pubdate) ? json.pubdate.filter(Boolean) : []
    };
}

async function requestDoubanRexxar(url) {
    if (!isTauriApp()) return null;
    try {
        const response = await tauriInvoke('make_http_request', {
            options: {
                url,
                method: 'GET',
                headers: {
                    'User-Agent': DOUBAN_REXXAR_UA,
                    'Referer': 'https://m.douban.com/',
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'zh-CN,zh;q=0.9',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                timeout_secs: 12
            }
        });
        if (!response || response.status < 200 || response.status >= 300) return null;
        return JSON.parse(response.body);
    } catch (e) {
        return null;
    }
}

async function fetchDoubanSubjectDetail(kind, id) {
    if (!kind || !id) return null;
    const key = `${kind}:${id}`;
    const cached = readDoubanJsonCache(DOUBAN_DETAIL_CACHE_PREFIX, key, DOUBAN_DETAIL_TTL_MS);
    if (cached) return cached;
    if (doubanDetailInflight.has(key)) return doubanDetailInflight.get(key);
    const request = requestDoubanRexxar(`${DOUBAN_REXXAR_BASE}/${kind}/${id}`)
        .then(json => {
            const detail = normalizeDoubanDetail(json, kind);
            if (detail) writeDoubanJsonCache(DOUBAN_DETAIL_CACHE_PREFIX, key, detail);
            return detail;
        })
        .finally(() => doubanDetailInflight.delete(key));
    doubanDetailInflight.set(key, request);
    return request;
}

async function findDoubanSubject(title, year) {
    const name = normalizeDoubanName(title);
    if (!name) return null;
    const cacheKey = `${name}|${year || ''}`;
    const cached = readDoubanJsonCache(DOUBAN_MATCH_CACHE_PREFIX, cacheKey, DOUBAN_MATCH_TTL_MS);
    if (cached) return cached;
    const url = `${DOUBAN_NEW_SEARCH_API_BASE}?sort=U&range=0,10&tags=&start=0&q=${encodeURIComponent(title)}`;
    let result;
    try {
        result = await fetchNewDoubanSearch({ urlToFetch: url });
    } catch (e) {
        return null;
    }
    const subjects = result && Array.isArray(result.subjects) ? result.subjects : [];
    let best = null;
    let bestScore = 0;
    subjects.forEach(item => {
        if (!item || !item.id) return;
        const itemName = normalizeDoubanName(item.title);
        if (!itemName) return;
        let score = 0;
        if (itemName === name) score = 100;
        else if (itemName.startsWith(name) || name.startsWith(itemName)) score = 70;
        else if (itemName.includes(name) || name.includes(itemName)) score = 50;
        if (!score) return;
        const itemYear = String(item.year || '').trim();
        const targetYear = String(year || '').trim();
        if (itemYear && targetYear) {
            const diff = Math.abs(parseInt(itemYear, 10) - parseInt(targetYear, 10));
            if (diff === 0) score += 30;
            else if (diff === 1) score += 15;
            else if (diff > 2) score -= 20;
        } else if (!itemYear && targetYear) {
            score -= 5;
        }
        const rate = Number(item.rate);
        if (Number.isFinite(rate)) score += rate * 0.5;
        if (score > bestScore) { bestScore = score; best = item; }
    });
    if (!best || bestScore < 50) return null;
    const match = { id: String(best.id), title: String(best.title || ''), year: String(best.year || ''), rate: Number(best.rate) || 0 };
    writeDoubanJsonCache(DOUBAN_MATCH_CACHE_PREFIX, cacheKey, match);
    return match;
}

// 详情页富化入口：返回评分/简介/导演/主演等，拿不到返回 null（调用方回退采集站字段）
async function fetchDoubanEnrichment(title, year, hintKind, episodeCount) {
    const match = await findDoubanSubject(title, year);
    if (!match) return null;
    let kinds;
    if (hintKind === 'tv' || hintKind === 'movie') kinds = [hintKind, hintKind === 'tv' ? 'movie' : 'tv'];
    else if (Number(episodeCount) > 1) kinds = ['tv', 'movie'];
    else kinds = ['movie', 'tv'];
    for (const kind of kinds) {
        const detail = await fetchDoubanSubjectDetail(kind, match.id);
        if (detail) return Object.assign({}, detail, { matched: match });
    }
    return null;
}

// ===== 豆瓣横版剧照（大屏首页 Hero / 详情页背景） =====
// 竖版海报拉到宽屏会又糊又裁；和 PandaTv 一样从相册里挑横版剧照：
// 宽 ≥600、比例 1.3–2.8，优先大的、接近 16:9 的。拿不到返回空串，调用方保持原样。
const DOUBAN_BACKDROP_CACHE_PREFIX = 'douban_backdrop_v1:';
const DOUBAN_BACKDROP_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const doubanBackdropInflight = new Map();

function doubanStillUrl(raw) {
    if (!raw) return '';
    const full = String(raw).startsWith('//') ? `https:${raw}` : String(raw);
    const match = full.match(/^https?:\/\/[^/]*doubanio\.com\/view\/photo\/[^/]+\/public\/(p\d+\.(?:jpe?g|png|webp))/i);
    if (!match) return '';
    // 相册接口返回的 qnmob3-sign 地址带签名会过期，统一换成 img3 的稳定地址
    return `https://img3.doubanio.com/view/photo/l/public/${match[1]}`;
}

function pickDoubanBackdrop(photos) {
    let best = '';
    let bestFit = -Infinity;
    (Array.isArray(photos) ? photos : []).forEach(photo => {
        const image = photo && photo.image;
        if (!image || image.is_animated) return;
        ['large', 'raw'].forEach(size => {
            const item = image[size];
            if (!item) return;
            const width = Number(item.width) || 0;
            const height = Number(item.height) || 0;
            if (!width || !height || width < 600) return;
            const ratio = width / height;
            if (ratio < 1.3 || ratio > 2.8) return;
            const url = doubanStillUrl(item.url);
            if (!url) return;
            const fit = Math.min(width, 1920) - Math.abs(ratio - 16 / 9) * 200;
            if (fit > bestFit) {
                bestFit = fit;
                best = url;
            }
        });
    });
    return best;
}

async function fetchDoubanBackdrop(kind, id) {
    if (!kind || !id) return '';
    const key = `${kind}:${id}`;
    const cached = readDoubanJsonCache(DOUBAN_BACKDROP_CACHE_PREFIX, key, DOUBAN_BACKDROP_TTL_MS);
    if (cached) return cached;
    if (doubanBackdropInflight.has(key)) return doubanBackdropInflight.get(key);
    const request = requestDoubanRexxar(`${DOUBAN_REXXAR_BASE}/${kind}/${id}/photos?count=16`)
        .then(json => {
            const url = pickDoubanBackdrop(json && json.photos);
            if (url) writeDoubanJsonCache(DOUBAN_BACKDROP_CACHE_PREFIX, key, url);
            return url;
        })
        .catch(() => '')
        .finally(() => doubanBackdropInflight.delete(key));
    doubanBackdropInflight.set(key, request);
    return request;
}
