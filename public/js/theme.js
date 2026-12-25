// 外观主题：深浅模式 + 主题色。放在 <head> 里同步执行，首屏绘制前就套上，避免闪一下默认色。
(function () {
    const STORAGE_MODE = 'themeMode';
    const STORAGE_ACCENT = 'themeAccent';
    const MODES = ['dark', 'light', 'system'];
    const ACCENTS = [
        { id: 'rose', name: '玫瑰粉' },
        { id: 'bamboo', name: '竹青绿' },
        { id: 'sky', name: '天青蓝' },
        { id: 'amber', name: '琥珀橙' },
        { id: 'violet', name: '紫罗兰' },
        { id: 'crimson', name: '绯红' }
    ];
    const DEFAULT_MODE = 'dark';
    const DEFAULT_ACCENT = 'rose';
    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function read(key, fallback, allowed) {
        try {
            const value = localStorage.getItem(key);
            return allowed.indexOf(value) >= 0 ? value : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function getMode() {
        return read(STORAGE_MODE, DEFAULT_MODE, MODES);
    }

    function getAccent() {
        return read(STORAGE_ACCENT, DEFAULT_ACCENT, ACCENTS.map(a => a.id));
    }

    // system：跟随设备的深浅色设置
    function resolveMode(mode) {
        if (mode === 'system') return media && !media.matches ? 'light' : 'dark';
        return mode === 'light' ? 'light' : 'dark';
    }

    function syncControls(mode, accent) {
        document.querySelectorAll('[data-theme-mode]').forEach(btn => {
            const active = btn.dataset.themeMode === mode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', active ? 'true' : 'false');
        });
        document.querySelectorAll('[data-accent-pick]').forEach(btn => {
            const active = btn.dataset.accentPick === accent;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', active ? 'true' : 'false');
        });
    }

    function apply() {
        const mode = getMode();
        const resolved = resolveMode(mode);
        const accent = getAccent();
        const root = document.documentElement;
        root.dataset.theme = resolved;
        root.dataset.themeMode = mode;
        root.dataset.accent = accent;
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', resolved === 'light' ? '#f6f4ef' : '#070709');
        syncControls(mode, accent);
    }

    function setMode(mode) {
        if (MODES.indexOf(mode) < 0) return;
        try { localStorage.setItem(STORAGE_MODE, mode); } catch (e) {}
        apply();
    }

    function setAccent(accent) {
        if (!ACCENTS.some(a => a.id === accent)) return;
        try { localStorage.setItem(STORAGE_ACCENT, accent); } catch (e) {}
        apply();
    }

    apply();

    if (media) {
        const onChange = () => { if (getMode() === 'system') apply(); };
        if (media.addEventListener) media.addEventListener('change', onChange);
        else if (media.addListener) media.addListener(onChange);
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('[data-theme-mode]').forEach(btn => {
            btn.addEventListener('click', () => setMode(btn.dataset.themeMode));
        });
        document.querySelectorAll('[data-accent-pick]').forEach(btn => {
            btn.addEventListener('click', () => setAccent(btn.dataset.accentPick));
        });
        apply();
    });

    window.JikanTheme = { getMode, getAccent, setMode, setAccent, apply, modes: MODES, accents: ACCENTS };
})();
