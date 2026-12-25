// 换源情报自检：node scripts/test-switch-intel.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../public/js/switch_intel.js', import.meta.url), 'utf8');

// 内存版 localStorage，给模块读写用
function makeEnv() {
    const data = new Map();
    const localStorage = {
        getItem: k => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: k => data.delete(k)
    };
    const mod = { exports: {} };
    vm.runInNewContext(src, {
        module: mod, exports: mod.exports, localStorage, Intl, Map, Object, Array, Math, Number, String, JSON, Date, setTimeout, clearTimeout, console
    });
    return { S: mod.exports, localStorage, data };
}

const { S, data } = makeEnv();
const T0 = 1700000000000;
const t = S._test;

// 1) 新源分数：四维 + baseline，空条目 = 0.675
const fresh = t.emptyEntry(T0);
const freshScore = t.scoreOf(fresh, T0);
assert.ok(Math.abs(freshScore - 0.675) < 1e-9, `empty score expected 0.675 got ${freshScore}`);
assert.equal(t.verdictOf(fresh, T0).cooled, false);
assert.ok(Math.abs(t.verdictOf(fresh, T0).rank - 0.675) < 1e-9);

// 2) 失败 → 冷却 + 排后；成功 → 解除冷却、分数上升
const failed = t.applyFailure(t.emptyEntry(T0), 'stall', T0, undefined, undefined);
assert.equal(failed.cooldownUntil, T0 + S.cfg.failedSourceCooldownSec * 1000);
assert.equal(t.verdictOf(failed, T0 + 1000).cooled, true);
assert.equal(t.verdictOf(failed, T0 + 1000).rank, -1);
assert.equal(t.verdictOf(failed, T0 + S.cfg.failedSourceCooldownSec * 1000 + 1).cooled, false, '冷却过期后恢复');

const recovered = t.applySuccess(failed, T0 + 1000, {}, undefined);
assert.equal(recovered.cooldownUntil, null);
assert.equal(t.verdictOf(recovered, T0 + 1000).cooled, false);

const healthy = t.applySuccess(t.emptyEntry(T0), T0, { startupMs: 1200, qualityRank: 4 }, undefined);
assert.ok(t.scoreOf(healthy, T0) > freshScore, '成功记录后分数应高于新源');
assert.ok(t.scoreOf(recovered, T0 + 1000) < t.scoreOf(healthy, T0 + 1000), '有失败史的源应低于一直成功的源');

// 3) 时间衰减：7 天后向 baseline 回落
const later = t.scoreOf(healthy, T0 + 7 * 86400000);
assert.ok(later < t.scoreOf(healthy, T0) && later > S.cfg.baseline, `decay expected between baseline and initial, got ${later}`);

// 4) compareVerdicts：冷却的排后，其余按 rank 降序
const vHealthy = { cooled: false, rank: 0.9 };
const vCooled = { cooled: true, rank: -1 };
const vMid = { cooled: false, rank: 0.6 };
assert.ok(t.compareVerdicts(vHealthy, vCooled) < 0);
assert.ok(t.compareVerdicts(vCooled, vMid) > 0);
assert.ok(t.compareVerdicts(vHealthy, vMid) < 0);

// 5) 预算：每集上限、最小间隔；只有 auto 计数
const ctx = { title: '三体', episodeIndex: 2 };
assert.equal(S.evaluateAutoSwitch({ ...ctx, now: T0 }).allowed, true);
S.recordAutoSwitch({ ...ctx, now: T0, sourceCode: 'a' });
// 手动事件不占预算
assert.equal(t.evaluateBudget([{ at: T0, mode: 'manual' }], T0, S.cfg).allowed, true, '手动事件不占预算');
assert.equal(S.evaluateAutoSwitch({ ...ctx, now: T0 + 1000 }).reason, 'interval');
assert.equal(S.evaluateAutoSwitch({ ...ctx, now: T0 + S.cfg.minIntervalSec * 1000 + 1 }).allowed, true);
S.recordAutoSwitch({ ...ctx, now: T0 + S.cfg.minIntervalSec * 1000 + 1, sourceCode: 'b' });
assert.equal(S.evaluateAutoSwitch({ ...ctx, now: T0 + 400000 }).reason, 'limit');
assert.equal(S.evaluateAutoSwitch({ title: '另一部', episodeIndex: 2, now: T0 }).allowed, true, '不同作品互不影响预算');
assert.equal(S.evaluateAutoSwitch({ title: '三体', episodeIndex: 3, now: T0 }).allowed, true, '不同集数互不影响预算');

// 6) 两级健康：作品级失败冷却 + 冷却中对候选排序
S.reset();
S.recordSuccess('alpha', { ...ctx, now: T0, startupMs: 800, qualityRank: 4 });
S.recordFailure('beta', 'stall', { ...ctx, now: T0 });
S.recordSuccess('gamma', { title: '别的片', episodeIndex: 0, now: T0 });
const ha = S.healthOf('alpha', { ...ctx, now: T0 + 1000 });
const hb = S.healthOf('beta', { ...ctx, now: T0 + 1000 });
const hg = S.healthOf('gamma', { ...ctx, now: T0 + 1000 });
assert.equal(hb.cooled, true, 'beta 在冷却中');
assert.equal(ha.cooled, false);
assert.ok(t.compareVerdicts(ha, hb) < 0, 'alpha 应排在冷却的 beta 前');
assert.equal(hg.cooled, false, '其他作品的失败不应冷却 gamma');
assert.ok(S.healthOf('unknown', { ...ctx, now: T0 }).rank > 0.5, '没有记录的新源用 baseline 分');
assert.equal(S.healthOf('alpha', { ...ctx, now: T0 + 1000 }).cooled, false);
assert.equal(S.healthOf('alpha', { title: '三体', episodeIndex: 2, now: T0 + 1000 }).cooled, false);

// 7) 写入 localStorage（flush 强制）
S.flush();
assert.ok(data.has('switchIntelV1'), 'flush 后应落盘');
const saved = JSON.parse(data.get('switchIntelV1'));
assert.ok(saved.sources.alpha && saved.sources.beta && saved.works, '落盘包含源级与作品级档案');

// 8) 手动换源 / 恢复：成功记录清掉冷却
S.recordSuccess('beta', { ...ctx, now: T0 + 2000 });
assert.equal(S.healthOf('beta', { title: '三体', episodeIndex: 2, now: T0 + 3000 }).cooled, false, '成功后应解除冷却');

console.log('switch_intel self-check OK');
