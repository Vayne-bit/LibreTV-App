// 订阅解析自检：node scripts/check-subscriptions.mjs
// 直接加载 public/js/subscriptions_core.js（浏览器全局脚本，用 new Function 求值），不引测试框架。

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'public', 'js', 'subscriptions_core.js'), 'utf8');

// 这些全局在浏览器里由其它脚本提供，这里补上最小的替身
const context = { URL, JSON, Set, Map, Number, String, Array, Object, Math, RegExp };
const loader = new Function('context', `
  const {URL, JSON, Set, Map, Number, String, Array, Object, Math, RegExp} = context;
  ${source}
  return {
    parse: subscriptionParse,
    normalize: subscriptionNormalize,
    exportList: subscriptionExport,
    toHostBase: subscriptionToHostBase,
    isDue: subscriptionIsDue,
    normalizeList: subscriptionNormalizeList,
    skipSummary: subscriptionSkipSummary,
    refreshLabel: subscriptionRefreshLabel,
    diffSources: subscriptionDiffSources,
  };
`);
const lib = loader(context);

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`  FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}
function eq(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label || ''} 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
  }
}

console.log('订阅解析自检');

check('LibreTV-SourceList：解析并归一化成主机根', () => {
  const text = JSON.stringify({
    name: '测试列表',
    version: 2,
    sources: [
      { name: '非凡', url: 'https://api.ffzyapi.com/api.php/provide/vod' },
      { name: '魔都', url: 'https://www.mdzyapi.com/', detail: 'https://www.mdzyapi.com' },
    ],
  });
  const parsed = lib.parse(text, 'https://example.com/sources.json');
  eq(parsed.name, '测试列表');
  eq(parsed.sources.map(s => s.url), ['https://api.ffzyapi.com', 'https://www.mdzyapi.com']);
  eq(parsed.stats.format, 'libretv');
  eq(parsed.stats.skipped, 0);
});

check('裸数组：视为点播源列表', () => {
  const parsed = lib.parse(JSON.stringify([{ name: 'A', url: 'https://a.com/api.php/provide/vod' }]));
  eq(parsed.stats.format, 'array');
  eq(parsed.sources[0].url, 'https://a.com');
});

check('TVBOX：跳过 spider / XML / 不可搜索，保留 type=1', () => {
  const text = JSON.stringify({
    sites: [
      { key: 'a', name: 'JSON源', type: 1, api: 'https://json.example.com/api.php/provide/vod' },
      { key: 'b', name: 'spider源', type: 3, api: 'csp_Spider' },
      { key: 'c', name: 'XML源', type: 0, api: 'https://xml.example.com/api.php/provide/vod/at/xml' },
      { key: 'd', name: '不可搜索', type: 1, api: 'https://nosearch.example.com', searchable: 0 },
      { key: 'e', name: 'jar源', type: 3, api: 'https://cdn.example.com/a.jar' },
    ],
    lives: [{ name: '直播', url: 'https://example.com/live.m3u' }],
  });
  const parsed = lib.parse(text);
  eq(parsed.stats.format, 'tvbox');
  eq(parsed.sources.map(s => s.name), ['JSON源']);
  eq(parsed.stats.skippedByReason.spider, 2);
  eq(parsed.stats.skippedByReason.xml, 1);
  eq(parsed.stats.skippedByReason.unsearchable, 1);
  eq(parsed.stats.skippedByReason.live, 1);
});

check('宽容 JSON：注释与尾逗号', () => {
  const text = `{
    // 共享配置常见注释
    "sources": [
      { "name": "A", "url": "https://a.com", },
    ],
  }`;
  const parsed = lib.parse(text);
  eq(parsed.sources[0].url, 'https://a.com');
});

check('非标准路径与带查询串的地址被跳过', () => {
  const parsed = lib.parse(JSON.stringify({
    sources: [
      { name: '标准', url: 'https://ok.com/api.php/provide/vod' },
      { name: '子路径', url: 'https://sub.com/vod/api.php/provide/vod' },
      { name: '查询串', url: 'https://q.com/api.php/provide/vod?key=1' },
      { name: '坏地址', url: 'not-a-url' },
    ],
  }));
  eq(parsed.sources.length, 1);
  eq(parsed.stats.skippedByReason.invalidPath, 2);
  eq(parsed.stats.skippedByReason.invalidUrl, 1);
});

check('同地址去重', () => {
  const parsed = lib.parse(JSON.stringify({
    sources: [
      { name: 'A', url: 'https://dup.com' },
      { name: 'B', url: 'https://dup.com/api.php/provide/vod' },
    ],
  }));
  eq(parsed.sources.length, 1);
});

check('全是无效源时抛错', () => {
  let threw = false;
  try {
    lib.parse(JSON.stringify({ sources: [{ url: 'nope' }] }));
  } catch (e) {
    threw = true;
  }
  eq(threw, true);
});

check('导出回环：导出后能被再次解析成同样的源', () => {
  const sources = [{ name: 'A', url: 'https://a.com', detail: '', isAdult: false }];
  const text = lib.exportList(sources, '我的源');
  const parsed = lib.parse(text);
  eq(parsed.sources[0].url, 'https://a.com');
  eq(parsed.sources[0].name, 'A');
  eq(JSON.parse(text).sources[0].url, 'https://a.com/api.php/provide/vod');
});

check('到期判断：关闭 / 暂停 / 未到期 / 已到期', () => {
  const now = 1_700_000_000_000;
  const day = 24 * 60 * 60 * 1000;
  eq(lib.isDue({ refreshDays: 0, lastSyncedAt: 0, paused: false }, now), false);
  eq(lib.isDue({ refreshDays: 1, lastSyncedAt: 0, paused: true }, now), false);
  eq(lib.isDue({ refreshDays: 1, lastSyncedAt: now - day / 2, paused: false }, now), false);
  eq(lib.isDue({ refreshDays: 1, lastSyncedAt: now - day - 1, paused: false }, now), true);
  eq(lib.isDue({ refreshDays: 1, lastSyncedAt: 0, paused: false }, now), true);
});

check('订阅条目清洗：坏数据丢弃、周期夹紧、同 key 去重', () => {
  const list = lib.normalizeList([
    { key: 'k1', url: 'https://a.com', refreshDays: 9999, lastError: 'HTTP 502', lastErrorAt: 123 },
    { key: 'k1', url: 'https://a.com', refreshDays: 1 },
    { key: 'k2', url: 'bad' },
    null,
  ]);
  eq(list.length, 1);
  eq(list[0].refreshDays, 365);
  eq(list[0].lastError, 'HTTP 502');
  eq(list[0].lastErrorAt, 123);
});

check('合并差集：只追加新地址，忽略已存在的', () => {
  const added = lib.diffSources(
    ['https://a.com', 'https://b.com/api.php/provide/vod'],
    [
      { name: 'A', url: 'https://a.com' },
      { name: 'B', url: 'https://b.com' },
      { name: 'C', url: 'https://c.com' },
    ]
  );
  eq(added.map(s => s.name), ['C']);
});

check('跳过原因汇总文案', () => {
  const summary = lib.skipSummary({ skippedByReason: { spider: 3, live: 2 }, truncated: 1 });
  eq(summary, 'spider 源 3、直播源 2、超出上限 1');
});

// ---- 删订阅清理自定义源：验证按 subUrl 批量删除 + selectedAPIs 索引重排 ----
const apiSource = readFileSync(join(root, 'public', 'js', 'api_management.js'), 'utf8');
function loadApiManagement(custom, selected) {
  // api_management.js 是浏览器全局脚本，这里补最小替身；用字符串拼接注入，避免它自带的模板字符串冲突
  const body = [
    'let customAPIs = ' + JSON.stringify(custom) + ';',
    'let selectedAPIs = ' + JSON.stringify(selected) + ';',
    'const localStorage = { setItem() {}, getItem() { return null; } };',
    'const document = { getElementById() { return null; }, querySelectorAll() { return []; } };',
    apiSource,
    'return { remove: removeCustomApisBySubscription, removeByIndices: removeCustomApisByIndices, custom: () => customAPIs, selected: () => selectedAPIs };',
  ].join('\n');
  return new Function(body)();
}

check('删订阅：只删该订阅导入的源，其它源保留', () => {
  const api = loadApiManagement(
    [
      { name: '手动', url: 'https://manual.com' },
      { name: 'A', url: 'https://a.com', subUrl: 'https://sub.json' },
      { name: 'B', url: 'https://b.com', subUrl: 'https://sub.json' },
      { name: 'C', url: 'https://c.com', subUrl: 'https://other.json' },
    ],
    ['custom_0', 'custom_1', 'custom_2', 'custom_3', 'builtin_x']
  );
  eq(api.remove('https://sub.json'), 2);
  eq(api.custom().map(a => a.name), ['手动', 'C']);
});

check('删订阅：selectedAPIs 丢掉被删项，后面的索引前移', () => {
  const api = loadApiManagement(
    [
      { name: '手动', url: 'https://manual.com' },
      { name: 'A', url: 'https://a.com', subUrl: 'https://sub.json' },
      { name: 'B', url: 'https://b.com', subUrl: 'https://sub.json' },
      { name: 'C', url: 'https://c.com', subUrl: 'https://other.json' },
    ],
    ['custom_0', 'custom_1', 'custom_3', 'builtin_x']
  );
  api.remove('https://sub.json');
  // custom_1 被删；custom_3（C）前移两位变 custom_1
  eq(api.selected(), ['custom_0', 'custom_1', 'builtin_x']);
  eq(api.custom().length, 2);
});

check('删订阅：没有匹配的源时不动任何东西', () => {
  const api = loadApiManagement(
    [{ name: '手动', url: 'https://manual.com' }],
    ['custom_0']
  );
  eq(api.remove('https://not-imported.json'), 0);
  eq(api.custom().map(a => a.name), ['手动']);
  eq(api.selected(), ['custom_0']);
});

check('多选删除：按索引批量删，索引重排、选中项同步', () => {
  const api = loadApiManagement(
    ['A', 'B', 'C', 'D'].map(name => ({ name, url: `https://${name}.com` })),
    ['custom_0', 'custom_1', 'custom_2', 'custom_3']
  );
  eq(api.removeByIndices([1, 3]), 2);
  eq(api.custom().map(a => a.name), ['A', 'C']);
  // custom_1、custom_3 被删；custom_2 前移一位变 custom_1
  eq(api.selected(), ['custom_0', 'custom_1']);
});

check('多选删除：越界/重复索引忽略，不存在时不改', () => {
  const api = loadApiManagement(
    [{ name: 'A', url: 'https://a.com' }],
    ['custom_0']
  );
  eq(api.removeByIndices([5, -1, 0, 0]), 1);
  eq(api.custom(), []);
  eq(api.selected(), []);
});

// ---- 订阅错误文案：Tauri 的 {error,details} 拒绝对象不能再显示成 [object Object] ----
const subsSource = readFileSync(join(root, 'public', 'js', 'subscriptions.js'), 'utf8');
function loadSubscriptions() {
  return new Function(subsSource + '\nreturn { errText: subscriptionErrorText, mirrorUrls: subscriptionMirrorUrls };')();
}

check('订阅错误文案：Tauri 的 {error,details} 对象转成可读文字', () => {
  const s = loadSubscriptions();
  eq(s.errText({ error: 'Connection error', details: 'dns error' }), 'Connection error：dns error');
  eq(s.errText({ error: 'Request timed out' }), 'Request timed out');
  eq(s.errText(new Error('HTTP 500')), 'HTTP 500');
  eq(s.errText('纯字符串'), '纯字符串');
  eq(s.errText(null), '未知错误');
  eq(s.errText({}), '未知错误');
});

check('镜像兜底：GitHub raw 生成 gh-proxy / jsDelivr，普通地址不套镜像', () => {
  const s = loadSubscriptions();
  const raw = 'https://raw.githubusercontent.com/Alexxu845/libretv-sources/main/sources.json';
  eq(s.mirrorUrls(raw), [
    'https://gh-proxy.com/' + raw,
    'https://cdn.jsdelivr.net/gh/Alexxu845/libretv-sources@main/sources.json',
  ]);
  eq(s.mirrorUrls('https://example.com/sources.json'), []);
});

console.log(`\n${passed} 项通过${process.exitCode ? '，有失败项' : ''}`);
