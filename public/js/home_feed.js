// 首页：推荐（轮播 + 横向榜单） + 分类频道（筛选 + 无限滚动） + “更多”列表

const DOUBAN_OLD_API = 'https://movie.douban.com/j/search_subjects';
const DOUBAN_NEW_API = 'https://movie.douban.com/j/new_search_subjects';

const HOME_ROWS = [
    { key: 'hot_movie', title: '热门电影', type: 'movie', tag: '热门' },
    { key: 'hot_tv', title: '热门剧集', type: 'tv', tag: '热门' },
    { key: 'top_movie', title: '高分佳作', type: 'movie', tag: '豆瓣高分', sort: 'rank' },
    { key: 'cn_tv', title: '国产剧', type: 'tv', tag: '国产剧' },
    { key: 'anime', title: '热门动漫', type: 'tv', tag: '日本动画' },
    { key: 'variety', title: '热门综艺', type: 'tv', tag: '综艺' },
    { key: 'new_movie', title: '最新电影', type: 'movie', tag: '最新', sort: 'time' },
    { key: 'us_tv', title: '美剧', type: 'tv', tag: '美剧' },
    { key: 'kr_tv', title: '韩剧', type: 'tv', tag: '韩剧' }
];

const HOME_CHANNELS = [
    { key: 'recommend', label: '推荐' },
    {
        key: 'movie', label: '电影', tags: '电影', fallback: { type: 'movie', tag: '热门' },
        genres: ['剧情', '喜剧', '动作', '爱情', '科幻', '动画', '悬疑', '惊悚', '恐怖', '犯罪', '奇幻', '冒险', '战争', '历史', '武侠', '家庭', '传记', '灾难']
    },
    {
        key: 'tv', label: '电视剧', tags: '电视剧', fallback: { type: 'tv', tag: '热门' },
        genres: ['剧情', '爱情', '喜剧', '悬疑', '犯罪', '古装', '武侠', '家庭', '奇幻', '科幻', '惊悚', '历史', '战争', '动作', '传记']
    },
    {
        key: 'anime', label: '动漫', tags: '动画', fallback: { type: 'tv', tag: '日本动画' },
        genres: ['剧情', '喜剧', '冒险', '奇幻', '科幻', '动作', '爱情', '悬疑', '运动', '音乐', '儿童', '家庭']
    },
    {
        key: 'variety', label: '综艺', tags: '综艺', fallback: { type: 'tv', tag: '综艺' },
        genres: ['真人秀', '脱口秀', '音乐', '歌舞']
    },
    {
        key: 'documentary', label: '纪录片', tags: '纪录片', fallback: { type: 'tv', tag: '纪录片' },
        genres: ['历史', '传记', '运动', '音乐', '战争', '犯罪']
    }
];

const CHANNEL_COUNTRIES = ['中国大陆', '美国', '中国香港', '中国台湾', '日本', '韩国', '英国', '法国', '德国', '泰国', '印度', '西班牙'];

const CHANNEL_SORTS = [
    { value: 'U', label: '近期热门' },
    { value: 'T', label: '标记最多' },
    { value: 'S', label: '评分最高' },
    { value: 'R', label: '最新上映' }
];

function channelYearOptions() {
    const year = new Date().getFullYear();
    const options = [];
    for (let y = year; y > year - 4; y--) options.push({ value: `${y},${y}`, label: String(y) });
    return options.concat([
        { value: '2020,2029', label: '2020年代' },
        { value: '2010,2019', label: '2010年代' },
        { value: '2000,2009', label: '2000年代' },
        { value: '1990,1999', label: '90年代' },
        { value: '1900,1989', label: '更早' }
    ]);
}

const CHANNEL_PAGE_SIZE = 20;
const LIST_PAGE_SIZE = 24;

const homeState = {
    initialized: false,
    channel: 'recommend',
    rowsObserver: null,
    bannerTimer: null,
    channels: {},
    channelObserver: null,
    list: null,
    listObserver: null,
    continueItems: [],
    continueToken: 0
};

// 本次会话里没匹配到豆瓣剧照的片名，避免每次回首页都重复请求
const continueBackdropMisses = new Set();

function isDoubanEnabled() {
    return localStorage.getItem('doubanEnabled') !== 'false';
}

function oldDoubanUrl({ type, tag, sort = 'recommend' }, start, limit) {
    const params = new URLSearchParams({ type, tag, sort, page_limit: String(limit), page_start: String(start) });
    return `${DOUBAN_OLD_API}?${params.toString()}`;
}

async function fetchDoubanSubjects(url) {
    try {
        const data = await fetchDoubanData(url);
        return { subjects: Array.isArray(data && data.subjects) ? data.subjects : [], error: data && data.error };
    } catch (e) {
        return { subjects: [], error: e };
    }
}

function normalizeSubject(subject) {
    const casts = Array.isArray(subject.casts) ? subject.casts.slice(0, 2).join(' ') : '';
    return { ...subject, subtitle: subject.subtitle || casts };
}

// ============ Channel tabs ============

function renderChannelTabs() {
    const tabs = document.getElementById('channelTabs');
    if (!tabs) return;
    tabs.innerHTML = HOME_CHANNELS.map(c =>
        `<button type="button" data-channel="${c.key}" class="${c.key === homeState.channel ? 'active' : ''}" role="tab">${c.label}</button>`
    ).join('');
    tabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-channel]');
        if (!btn) return;
        const key = btn.dataset.channel;
        replaceHash(key === 'recommend' ? '#home' : `#home/${key}`);
    });
}

function initHomeFeed() {
    if (homeState.initialized) return;
    homeState.initialized = true;
    renderChannelTabs();
    setupRowArrows(document.getElementById('homeRows'));
    setupRowArrows(document.getElementById('homeRank'));
    setupContinueWatching();
    applyDoubanEnabledState();
}

function applyDoubanEnabledState() {
    const enabled = isDoubanEnabled();
    renderContinueWatching();
    document.getElementById('doubanDisabledTip')?.classList.toggle('hidden', enabled);
    document.getElementById('channelTabs')?.classList.toggle('hidden', !enabled);
    document.getElementById('homeRows')?.classList.toggle('hidden', !enabled);
    document.getElementById('homeRank')?.classList.toggle('hidden', !enabled || !document.querySelector('#homeRank .rank-card'));
    if (!enabled) {
        document.getElementById('homeBanner')?.classList.add('hidden');
        document.getElementById('homeChannel')?.classList.add('hidden');
        document.getElementById('homeRecommend')?.classList.remove('hidden');
        stopBannerTimer();
        return;
    }
    showHomeChannel(homeState.channel, true);
}

function refreshHomeFeed() {
    if (!homeState.initialized) return;
    const rows = document.getElementById('homeRows');
    if (rows) rows.innerHTML = '';
    if (homeState.rowsObserver) { homeState.rowsObserver.disconnect(); homeState.rowsObserver = null; }
    const banner = document.getElementById('homeBanner');
    if (banner) { banner.innerHTML = ''; banner.dataset.loaded = ''; }
    const rank = document.getElementById('homeRank');
    if (rank) { rank.innerHTML = ''; rank.dataset.loaded = ''; rank.classList.add('hidden'); }
    homeState.channels = {};
    applyDoubanEnabledState();
}

function showHomeChannel(key, force = false) {
    if (!HOME_CHANNELS.some(c => c.key === key)) key = 'recommend';
    const changed = homeState.channel !== key;
    homeState.channel = key;
    document.querySelectorAll('#channelTabs [data-channel]').forEach(btn => btn.classList.toggle('active', btn.dataset.channel === key));
    const activeTab = document.querySelector(`#channelTabs [data-channel="${key}"]`);
    if (activeTab) activeTab.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (!isDoubanEnabled()) return;

    const recommend = document.getElementById('homeRecommend');
    const channel = document.getElementById('homeChannel');
    if (key === 'recommend') {
        recommend.classList.remove('hidden');
        channel.classList.add('hidden');
        renderContinueWatching();
        renderRecommend();
        startBannerTimer();
    } else {
        stopBannerTimer();
        recommend.classList.add('hidden');
        channel.classList.remove('hidden');
        if (changed || force || !channel.dataset.channel) renderChannel(key);
    }
}

// ============ Recommend: banner + rows ============

// 榜单行和「继续观看」共用的行外壳：标题 + 可选「更多」+ 左右箭头 + 轨道
const ROW_ARROW_PREV = `<button type="button" class="row-arrow prev" data-dir="-1" aria-label="向左">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>
    </button>`;
const ROW_ARROW_NEXT = `<button type="button" class="row-arrow next" data-dir="1" aria-label="向右">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
    </button>`;

function feedRowShellHtml({ title, trackHtml, trackClass = '', rowKey = '', moreKey = '', sectionClass = '' }) {
    const more = moreKey
        ? `<button type="button" class="row-more" data-go="list/${moreKey}">更多
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>
                </button>`
        : '';
    return `<section class="feed-row${sectionClass ? ' ' + sectionClass : ''}"${rowKey ? ` data-row="${rowKey}"` : ''}>
        <div class="row-head">
            <h2 class="row-title">${title}</h2>
            ${more}
        </div>
        <div class="row-body">
            ${ROW_ARROW_PREV}
            <div class="row-track${trackClass ? ' ' + trackClass : ''}">${trackHtml}</div>
            ${ROW_ARROW_NEXT}
        </div>
    </section>`;
}

// ============ 继续观看 ============

const CONTINUE_MAX_ITEMS = 10;

// 有进度、没看完的记录才进这一行；按最近观看时间倒序
function continueWatchingItems() {
    const history = typeof getViewingHistory === 'function' ? getViewingHistory() : [];
    return history
        .filter(item => {
            const position = Number(item && item.playbackPosition) || 0;
            const duration = Number(item && item.duration) || 0;
            if (position <= 10 || duration <= 0) return false;
            return position / duration < 0.95;
        })
        .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
        .slice(0, CONTINUE_MAX_ITEMS);
}

function continueItemMeta(item, percent) {
    const episodes = Array.isArray(item.episodes) ? item.episodes : [];
    const episodeLabel = episodes.length > 1
        ? `第 ${(Number(item.episodeIndex) || 0) + 1} 集`
        : '';
    return [episodeLabel, `已看 ${percent}%`].filter(Boolean).join('，');
}

function renderContinueWatching() {
    const container = document.getElementById('homeContinue');
    if (!container) return;
    const items = continueWatchingItems();
    if (items.length === 0) {
        homeState.continueItems = [];
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
    }
    // 点击时用这份快照，不再拿 DOM 下标回查（渲染后历史变了会播错片）
    homeState.continueItems = items;
    const token = ++homeState.continueToken;
    container.classList.remove('hidden');
    const trackHtml = items.map((item, index) => {
        const percent = Math.min(100, Math.round((item.playbackPosition / item.duration) * 100));
        const poster = item.cover && /^https?:\/\//i.test(item.cover) ? posterSrc(item.cover, 'm') : '';
        return `<button type="button" class="poster-card continue-card" data-continue-index="${index}" aria-label="继续观看 ${escapeHtml(item.title || '')}" style="--continue-poster:url('${escapeHtml(poster)}')">
            <div class="poster-thumb continue-art">
                ${posterImgHtml(item.cover || '', item.title || '')}
                <span class="continue-play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5z"/></svg>
                </span>
                <div class="continue-progress"><i style="width:${percent}%"></i></div>
            </div>
            <div class="poster-title">${escapeHtml(item.title || '')}</div>
            <div class="poster-sub">${escapeHtml(continueItemMeta(item, percent))}</div>
        </button>`;
    }).join('');
    container.innerHTML = feedRowShellHtml({
        title: '继续观看',
        sectionClass: 'continue-row',
        trackClass: 'continue-track',
        trackHtml
    });
    hydrateContinueBackdrops(items, token);
}

// 继续观看改成 16:9 横图：按片名去豆瓣找剧照；找不到就保留模糊竖海报兜底
async function hydrateContinueBackdrops(items, token) {
    if (!isDoubanEnabled()) return;
    if (typeof findDoubanSubject !== 'function' || typeof fetchDoubanBackdrop !== 'function') return;
    for (let i = 0; i < items.length; i++) {
        if (homeState.continueToken !== token) return;
        const item = items[i];
        const title = item.title || '';
        if (!title || continueBackdropMisses.has(title)) continue;
        try {
            const match = await findDoubanSubject(title, '');
            if (!match || homeState.continueToken !== token) {
                if (!match) continueBackdropMisses.add(title);
                continue;
            }
            const episodeCount = Array.isArray(item.episodes) ? item.episodes.length : 0;
            let kind = episodeCount > 1 ? 'tv' : 'movie';
            let url = await fetchDoubanBackdrop(kind, match.id);
            if (!url) {
                kind = kind === 'tv' ? 'movie' : 'tv';
                url = await fetchDoubanBackdrop(kind, match.id);
            }
            if (!url) {
                continueBackdropMisses.add(title);
                continue;
            }
            if (homeState.continueToken !== token) continue;
            const card = document.querySelector(`#homeContinue .continue-card[data-continue-index="${i}"]`);
            if (!card) continue;
            card.classList.add('has-backdrop');
            card.style.setProperty('--continue-backdrop', `url("${posterSrc(url, 'l')}")`);
            continueBackdropMisses.delete(title);
        } catch (e) {
            // 单条失败不影响其余卡片，保持竖海报兜底；下次再试
        }
    }
}

function setupContinueWatching() {
    const container = document.getElementById('homeContinue');
    if (container) {
        setupRowArrows(container);
        container.addEventListener('click', e => {
            const card = e.target.closest('[data-continue-index]');
            if (!card) return;
            const item = homeState.continueItems[Number(card.dataset.continueIndex)];
            if (!item) return;
            playFromHistory(item.url || '', item.title || '', item.episodeIndex || 0, item.playbackPosition || 0);
        });
    }
    // 播放页是独立页面，返回首页时 pageshow 会触发；重新算一遍进度
    window.addEventListener('pageshow', () => {
        if (!document.getElementById('page-home')?.classList.contains('hidden')) renderContinueWatching();
    });
}

function renderRecommend() {
    const rows = document.getElementById('homeRows');
    if (!rows || rows.childElementCount > 0) return;

    rows.innerHTML = HOME_ROWS.map(row => feedRowShellHtml({
        title: row.title,
        rowKey: row.key,
        moreKey: row.key,
        trackHtml: skeletonCardsHtml(8)
    })).join('');

    homeState.rowsObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            observer.unobserve(entry.target);
            loadHomeRow(entry.target);
        });
    }, { rootMargin: '300px 0px' });
    rows.querySelectorAll('.feed-row').forEach(section => homeState.rowsObserver.observe(section));

    loadBanner();
    loadRankRow();
}

async function loadHomeRow(section) {
    const row = HOME_ROWS.find(r => r.key === section.dataset.row);
    const track = section.querySelector('.row-track');
    if (!row || !track) return;
    const { subjects } = await fetchDoubanSubjects(oldDoubanUrl(row, 0, 18));
    if (subjects.length === 0) {
        track.outerHTML = `<div class="row-error">暂时没有加载到内容 <button type="button" class="text-btn" data-retry-row="${row.key}">重试</button></div>`;
        return;
    }
    track.innerHTML = subjects.map(s => doubanCardHtml(normalizeSubject(s))).join('');
}

function setupRowArrows(container) {
    if (!container) return;
    container.addEventListener('click', (e) => {
        const arrow = e.target.closest('.row-arrow');
        if (arrow) {
            const track = arrow.parentElement.querySelector('.row-track');
            if (track) track.scrollBy({ left: Number(arrow.dataset.dir) * track.clientWidth * 0.9, behavior: 'smooth' });
            return;
        }
        const retry = e.target.closest('[data-retry-row]');
        if (retry) {
            const section = retry.closest('.feed-row');
            retry.parentElement.outerHTML = `<div class="row-track">${skeletonCardsHtml(8)}</div>`;
            loadHomeRow(section);
        }
    });
}

async function loadBanner() {
    const banner = document.getElementById('homeBanner');
    if (!banner || banner.dataset.loaded) return;
    banner.dataset.loaded = '1';
    const [movies, tvs] = await Promise.all([
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[0], 0, 18)),
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[1], 0, 18))
    ]);
    const items = [];
    for (let i = 0; i < 4; i++) {
        if (movies.subjects[i]) items.push({ ...movies.subjects[i], kind: '电影', dbKind: 'movie' });
        if (tvs.subjects[i]) items.push({ ...tvs.subjects[i], kind: '剧集', dbKind: 'tv' });
    }
    if (items.length === 0) { banner.dataset.loaded = ''; return; }

    banner.innerHTML = `
        <div class="banner-track">
            ${items.map(item => {
                // l 尺寸偶尔没有，铺两层：l 加载失败时还能退到 m，不至于只剩一层灰
                const coverL = posterSrc(item.cover, 'l');
                const coverM = posterSrc(item.cover, 'm');
                const rate = item.rate && item.rate !== '0' ? item.rate : '';
                const art = `url('${escapeHtml(coverL)}'),url('${escapeHtml(coverM)}')`;
                return `<button type="button" class="banner-slide" data-card="douban" data-title="${escapeHtml(item.title)}" style="--banner-art: ${art}">
                    <div class="banner-bg"></div>
                    <div class="banner-info">
                        <span class="banner-tag">热门${item.kind}</span>
                        <div class="banner-title">${escapeHtml(item.title)}</div>
                        <div class="banner-meta">${rate ? `<b>${escapeHtml(rate)}</b>豆瓣评分` : (item.episodes_info ? escapeHtml(item.episodes_info) : '')}</div>
                        <div class="banner-facts" hidden></div>
                        <span class="btn-primary banner-cta">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
                            搜索播放
                        </span>
                    </div>
                </button>`;
            }).join('')}
        </div>
        <button type="button" class="banner-nav prev" aria-label="上一张">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
        <button type="button" class="banner-nav next" aria-label="下一张">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>
        <div class="banner-dots">${items.map((_, i) => `<i class="${i === 0 ? 'active' : ''}"></i>`).join('')}</div>`;
    banner.classList.remove('hidden');

    const track = banner.querySelector('.banner-track');
    const dots = banner.querySelectorAll('.banner-dots i');
    track.addEventListener('scroll', () => {
        const index = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
        dots.forEach((dot, i) => dot.classList.toggle('active', i === index));
    }, { passive: true });
    ['pointerdown', 'mouseenter', 'touchstart'].forEach(type => track.addEventListener(type, stopBannerTimer, { passive: true }));
    ['mouseleave', 'touchend'].forEach(type => track.addEventListener(type, startBannerTimer, { passive: true }));
    const goTo = step => {
        const count = track.children.length;
        const index = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
        const next = (index + step + count) % count;
        stopBannerTimer();
        track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' });
        startBannerTimer();
    };
    banner.querySelector('.banner-nav.prev')?.addEventListener('click', () => goTo(-1));
    banner.querySelector('.banner-nav.next')?.addEventListener('click', () => goTo(1));
    startBannerTimer();
    hydrateBannerBackdrops(items);
    hydrateBannerFacts(items);
}

// Hero 补一行元信息：年份 · 地区 · 类型（豆瓣详情，24h 缓存）
async function hydrateBannerFacts(items) {
    if (!isDoubanEnabled() || typeof fetchDoubanSubjectDetail !== 'function') return;
    const slides = document.querySelectorAll('#homeBanner .banner-slide');
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const slide = slides[i];
        if (!slide || !item.dbKind || !item.id) continue;
        try {
            const detail = await fetchDoubanSubjectDetail(item.dbKind, String(item.id));
            if (!detail) continue;
            const facts = [detail.year, (detail.countries || [])[0], (detail.genres || []).slice(0, 2).join(' / ')]
                .filter(Boolean).join(' · ');
            if (!facts) continue;
            const el = slide.querySelector('.banner-facts');
            if (el) {
                el.textContent = facts;
                el.hidden = false;
            }
        } catch (e) {
            // 拿不到就保持隐藏
        }
    }
}

// 热播榜：热门电影 + 热门剧集交错取前 10，卡片带大序号
async function loadRankRow() {
    const box = document.getElementById('homeRank');
    if (!box || box.dataset.loaded || !isDoubanEnabled()) return;
    box.dataset.loaded = '1';
    const [movies, tvs] = await Promise.all([
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[0], 0, 10)),
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[1], 0, 10))
    ]);
    const items = [];
    for (let i = 0; i < 5; i++) {
        if (movies.subjects[i]) items.push({ ...movies.subjects[i], kind: '电影' });
        if (tvs.subjects[i]) items.push({ ...tvs.subjects[i], kind: '剧集' });
    }
    if (items.length < 3) {
        box.dataset.loaded = '';
        return;
    }
    const trackHtml = items.map((item, i) => rankCardHtml(normalizeSubject(item), i + 1)).join('');
    box.innerHTML = feedRowShellHtml({
        title: '热播榜',
        sectionClass: 'rank-row',
        trackClass: 'rank-track',
        moreKey: 'hot_movie',
        trackHtml
    });
    box.classList.remove('hidden');
}

// 大屏 Hero：逐张补豆瓣横版剧照（PandaTv 同款思路）。拿不到就保留手机端的「模糊海报 + 右侧完整海报」兜底
function hydrateBannerBackdrops(items) {
    if (typeof fetchDoubanBackdrop !== 'function' || typeof isWideLayout !== 'function' || !isWideLayout()) return;
    const slides = document.querySelectorAll('#homeBanner .banner-slide');
    let cursor = 0;
    const next = () => {
        if (cursor >= items.length || cursor >= slides.length) return;
        const index = cursor++;
        const item = items[index];
        const slide = slides[index];
        if (!item || !item.dbKind || !item.id) { next(); return; }
        fetchDoubanBackdrop(item.dbKind, String(item.id)).then(url => {
            if (!url) return;
            const src = posterSrc(url, 'l');
            if (!src) return;
            const img = new Image();
            img.onload = () => {
                slide.style.setProperty('--banner-backdrop', `url("${src}")`);
                slide.classList.add('has-backdrop');
            };
            img.src = src;
        }).catch(() => {}).finally(next);
    };
    next();
}

function startBannerTimer() {
    stopBannerTimer();
    homeState.bannerTimer = setInterval(() => {
        const track = document.querySelector('#homeBanner .banner-track');
        if (!track || !track.offsetParent) return;
        const count = track.children.length;
        const index = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
        track.scrollTo({ left: ((index + 1) % count) * track.clientWidth, behavior: 'smooth' });
    }, 4000);
}

function stopBannerTimer() {
    if (homeState.bannerTimer) clearInterval(homeState.bannerTimer);
    homeState.bannerTimer = null;
}

// ============ Channel pages ============

function getChannelState(key) {
    if (!homeState.channels[key]) {
        homeState.channels[key] = { genre: '', country: '', year: '', sort: 'U', start: 0, items: [], done: false, loading: false, mode: 'new', token: 0 };
    }
    return homeState.channels[key];
}

function renderChannel(key) {
    const channel = HOME_CHANNELS.find(c => c.key === key);
    const state = getChannelState(key);
    const root = document.getElementById('homeChannel');
    root.dataset.channel = key;

    const line = (name, options, current) => `
        <div class="filter-line" data-filter="${name}">
            ${options.map(o => `<button type="button" data-value="${escapeHtml(o.value)}" class="${o.value === current ? 'active' : ''}">${escapeHtml(o.label)}</button>`).join('')}
        </div>`;
    const select = (name, label, options, current) => `
        <label class="filter-select${current ? ' active' : ''}">
            <span>${label}</span>
            <select data-filter="${name}" aria-label="${label}">
                ${options.map(o => `<option value="${escapeHtml(o.value)}"${o.value === current ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>
        </label>`;
    const all = [{ value: '', label: '全部' }];
    // 两行：类型一行，地区/年份/排序收成三个紧凑下拉
    document.getElementById('channelFilters').innerHTML = `
        <div class="filter-row filter-genres">${line('genre', all.concat(channel.genres.map(g => ({ value: g, label: g }))), state.genre)}</div>
        <div class="filter-row filter-selects">
            ${select('country', '地区', all.concat(CHANNEL_COUNTRIES.map(c => ({ value: c, label: c }))), state.country)}
            ${select('year', '年份', all.concat(channelYearOptions()), state.year)}
            ${select('sort', '排序', CHANNEL_SORTS, state.sort)}
        </div>`;

    const grid = document.getElementById('channelGrid');
    grid.innerHTML = state.items.map(s => doubanCardHtml(normalizeSubject(s))).join('');
    updateChannelHint(state);
    updateChannelSentinel(state);
    if (state.items.length === 0) loadChannelPage(key);
    observeChannelSentinel();
}

function updateChannelHint(state) {
    const hint = document.getElementById('channelHint');
    if (!hint) return;
    hint.classList.toggle('hidden', state.mode !== 'old');
    hint.textContent = '豆瓣筛选接口暂时不可用，已为你展示热门内容';
}

function updateChannelSentinel(state) {
    const sentinel = document.getElementById('channelSentinel');
    if (!sentinel) return;
    if (state.loading) sentinel.innerHTML = '<div class="spinner"></div>';
    else if (state.done) sentinel.textContent = state.items.length ? '已经到底啦' : '没有符合条件的内容';
    else sentinel.textContent = '';
}

function buildChannelUrl(channel, state) {
    if (state.mode === 'old') return oldDoubanUrl(channel.fallback, state.start, CHANNEL_PAGE_SIZE);
    const params = new URLSearchParams({ sort: state.sort, range: '0,10', tags: channel.tags, start: String(state.start) });
    if (state.genre) params.set('genres', state.genre);
    if (state.country) params.set('countries', state.country);
    if (state.year) params.set('year_range', state.year);
    return `${DOUBAN_NEW_API}?${params.toString()}`;
}

async function loadChannelPage(key) {
    const channel = HOME_CHANNELS.find(c => c.key === key);
    const state = getChannelState(key);
    if (!channel || state.loading || state.done) return;
    state.loading = true;
    const token = ++state.token;
    const isCurrent = () => homeState.channel === key && token === state.token;
    if (isCurrent()) {
        updateChannelSentinel(state);
        if (state.items.length === 0) document.getElementById('channelGrid').innerHTML = skeletonCardsHtml(12);
    }

    let { subjects, error } = await fetchDoubanSubjects(buildChannelUrl(channel, state));
    if (token !== state.token) return;
    if (state.mode === 'new' && state.start === 0 && subjects.length === 0 && error) {
        state.mode = 'old';
        ({ subjects } = await fetchDoubanSubjects(buildChannelUrl(channel, state)));
        if (token !== state.token) return;
    }

    state.loading = false;
    state.items.push(...subjects);
    state.start += subjects.length;
    if (subjects.length < CHANNEL_PAGE_SIZE / 2) state.done = true;

    if (!isCurrent()) return;
    const grid = document.getElementById('channelGrid');
    if (state.items.length === subjects.length) grid.innerHTML = '';
    grid.insertAdjacentHTML('beforeend', subjects.map(s => doubanCardHtml(normalizeSubject(s))).join(''));
    updateChannelHint(state);
    updateChannelSentinel(state);
    requestAnimationFrame(checkChannelSentinel);
}

function observeChannelSentinel() {
    if (homeState.channelObserver) return;
    homeState.channelObserver = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) checkChannelSentinel();
    }, { rootMargin: '600px 0px' });
    homeState.channelObserver.observe(document.getElementById('channelSentinel'));
}

function checkChannelSentinel() {
    const key = homeState.channel;
    const sentinel = document.getElementById('channelSentinel');
    if (key === 'recommend' || !sentinel || !sentinel.offsetParent) return;
    const rect = sentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight + 600) loadChannelPage(key);
}

function setupChannelFilters() {
    const filters = document.getElementById('channelFilters');
    if (!filters) return;
    const apply = (filter, value, el) => {
        const state = getChannelState(homeState.channel);
        state[filter] = value;
        Object.assign(state, { start: 0, items: [], done: false, loading: false, mode: 'new' });
        state.token++;
        if (el) {
            if (el.tagName === 'SELECT') {
                el.closest('.filter-select')?.classList.toggle('active', !!value);
            } else {
                el.closest('.filter-line')?.querySelectorAll('[data-value]').forEach(b => b.classList.toggle('active', b === el));
            }
        }
        document.getElementById('channelGrid').innerHTML = '';
        loadChannelPage(homeState.channel);
    };
    filters.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-value]');
        const line = e.target.closest('.filter-line[data-filter]');
        if (!btn || !line) return;
        apply(line.dataset.filter, btn.dataset.value, btn);
    });
    filters.addEventListener('change', (e) => {
        const sel = e.target.closest('select[data-filter]');
        if (!sel) return;
        apply(sel.dataset.filter, sel.value, sel);
    });
}

// ============ "更多" list page ============

function showListPage(key) {
    const row = HOME_ROWS.find(r => r.key === key) || HOME_ROWS[0];
    const titleEl = document.getElementById('listTitle');
    if (titleEl) titleEl.textContent = row.title;
    if (!homeState.list || homeState.list.key !== row.key) {
        homeState.list = { key: row.key, start: 0, done: false, loading: false, token: (homeState.list ? homeState.list.token + 1 : 0) };
        document.getElementById('listGrid').innerHTML = skeletonCardsHtml(12);
        loadListPage();
    }
    if (!homeState.listObserver) {
        homeState.listObserver = new IntersectionObserver((entries) => {
            if (entries.some(e => e.isIntersecting)) loadListPage();
        }, { rootMargin: '600px 0px' });
        homeState.listObserver.observe(document.getElementById('listSentinel'));
    }
}

async function loadListPage() {
    const list = homeState.list;
    if (!list || list.loading || list.done) return;
    const row = HOME_ROWS.find(r => r.key === list.key);
    list.loading = true;
    const token = list.token;
    const sentinel = document.getElementById('listSentinel');
    sentinel.innerHTML = '<div class="spinner"></div>';

    const { subjects } = await fetchDoubanSubjects(oldDoubanUrl(row, list.start, LIST_PAGE_SIZE));
    if (homeState.list !== list || token !== list.token) return;
    list.loading = false;
    const grid = document.getElementById('listGrid');
    if (list.start === 0) grid.innerHTML = '';
    grid.insertAdjacentHTML('beforeend', subjects.map(s => doubanCardHtml(normalizeSubject(s))).join(''));
    list.start += subjects.length;
    if (subjects.length < LIST_PAGE_SIZE / 2) list.done = true;
    sentinel.textContent = list.done ? (list.start ? '已经到底啦' : '暂时没有内容') : '';

    const rect = sentinel.getBoundingClientRect();
    if (!list.done && sentinel.offsetParent && rect.top < window.innerHeight + 600) loadListPage();
}

// ============ Hot search ============

async function loadHotSearch() {
    const box = document.getElementById('hotSearch');
    const listEl = document.getElementById('hotSearchList');
    if (!box || !listEl || listEl.childElementCount > 0 || !isDoubanEnabled()) return;
    const [movies, tvs] = await Promise.all([
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[0], 0, 18)),
        fetchDoubanSubjects(oldDoubanUrl(HOME_ROWS[1], 0, 18))
    ]);
    const titles = [];
    for (let i = 0; i < 18 && titles.length < 12; i++) {
        [tvs.subjects[i], movies.subjects[i]].forEach(s => {
            if (s && s.title && !titles.includes(s.title) && titles.length < 12) titles.push(s.title);
        });
    }
    if (titles.length === 0) return;
    listEl.innerHTML = titles.map((t, i) =>
        `<button type="button" class="hot-item" data-hot="${escapeHtml(t)}"><span class="hot-rank">${i + 1}</span><span>${escapeHtml(t)}</span></button>`
    ).join('');
    box.classList.remove('hidden');
}

document.addEventListener('DOMContentLoaded', setupChannelFilters);
