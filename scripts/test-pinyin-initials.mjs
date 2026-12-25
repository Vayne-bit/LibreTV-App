// 拼音首字母模块自检：node scripts/test-pinyin-initials.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../public/js/pinyin_initials.js', import.meta.url), 'utf8');
const mod = { exports: {} };
vm.runInNewContext(src, { module: mod, exports: mod.exports, Intl, Map, String, console });
const P = mod.exports;

assert.equal(P.available(), true, 'Intl.Collator 在 Node 下应可用');
assert.equal(P.of('蜡笔小新'), 'lbxx');
assert.equal(P.of('云之羽'), 'yzy');
assert.equal(P.of('三体'), 'st');
assert.equal(P.of('三体 2023'), 'st2023');
assert.equal(P.of('abc'), 'abc');
assert.equal(P.of(''), '');
assert.equal(P.matches('蜡笔小新', 'lbxx'), true);
assert.equal(P.matches('蜡笔小新', 'LBX'), true);
assert.equal(P.matches('蜡笔小新', 'lbx'), true);
assert.equal(P.matches('蜡笔小新', 'xyz'), false);
assert.equal(P.matches('蜡笔小新', '蜡笔'), false, '中文 query 不走拼音分支');
assert.equal(P.matches('两京十五日', 'ljswr'), true);
assert.equal(P.matches('肖申克的救赎', 'xskdjs'), true);

// 缓存路径与大小写归一化
assert.equal(P.of('蜡笔小新'), 'lbxx');
assert.equal(P.of('The Office'), 'theoffice', '英文标题取全部字母序列');
assert.equal(P.matches('The Office', 'the'), true);
console.log('pinyin_initials self-check OK');
