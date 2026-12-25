package app.jikan.tv

import app.jikan.tv.playback.BudgetConfig
import app.jikan.tv.playback.FailureKind
import app.jikan.tv.playback.HealthConfig
import app.jikan.tv.playback.HealthEntry
import app.jikan.tv.playback.HealthRules
import app.jikan.tv.playback.HealthVerdict
import app.jikan.tv.playback.SwitchBudgetRules
import app.jikan.tv.playback.SwitchEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SwitchIntelTest {
    private val t0 = 1_700_000_000_000L
    private val cfg = HealthConfig()

    @Test
    fun `空条目的 baseline 分`() {
        val entry = HealthEntry("demo", scoredAt = t0)
        assertEquals(0.675, HealthRules.scoreOf(entry, t0, cfg), 1e-9)
        assertFalse(HealthRules.verdictOf(entry, t0, cfg).cooled)
    }

    @Test
    fun `失败进入冷却且冷却期内排最后`() {
        val failed = HealthRules.withFailure(
            HealthEntry("a", scoredAt = t0), FailureKind.STALL, t0, cfg, 300.0
        )
        val verdict = HealthRules.verdictOf(failed, t0 + 1000, cfg)
        assertTrue(verdict.cooled)
        assertEquals(-1.0, verdict.rank, 0.0)
        assertFalse(HealthRules.verdictOf(failed, t0 + 300_001, cfg).cooled)
    }

    @Test
    fun `成功记录提高分数并解除冷却`() {
        val fresh = HealthEntry("a", scoredAt = t0)
        val healthy = HealthRules.withSuccess(fresh, t0, 1.2, 4, cfg)
        assertTrue(HealthRules.scoreOf(healthy, t0, cfg) > HealthRules.scoreOf(fresh, t0, cfg))

        val failed = HealthRules.withFailure(fresh, FailureKind.PROBE, t0, cfg, 300.0)
        val recovered = HealthRules.withSuccess(failed, t0 + 1000, null, null, cfg)
        assertEquals(0L, recovered.cooldownUntil)
        assertFalse(HealthRules.verdictOf(recovered, t0 + 2000, cfg).cooled)
    }

    @Test
    fun `分数随时间衰减向 baseline 回落`() {
        val healthy = HealthRules.withSuccess(HealthEntry("a", scoredAt = t0), t0, 0.5, 4, cfg)
        val now = HealthRules.scoreOf(healthy, t0, cfg)
        val later = HealthRules.scoreOf(healthy, t0 + 7L * 86_400_000L, cfg)
        assertTrue(later < now)
        assertTrue(later > cfg.baseline)
    }

    @Test
    fun `换源预算只统计自动且限制次数与间隔`() {
        assertTrue(SwitchBudgetRules.evaluateSwitch(emptyList(), t0, BudgetConfig()).allowed)

        val once = listOf(SwitchEvent(t0, "auto"))
        val tooSoon = SwitchBudgetRules.evaluateSwitch(once, t0 + 1000, BudgetConfig())
        assertFalse(tooSoon.allowed)
        assertEquals("interval", tooSoon.reason)
        assertTrue(SwitchBudgetRules.evaluateSwitch(once, t0 + 91_000, BudgetConfig()).allowed)

        // 手动换源不占预算
        val manual = listOf(SwitchEvent(t0, "manual"), SwitchEvent(t0 + 1000, "manual"))
        assertTrue(SwitchBudgetRules.evaluateSwitch(manual, t0 + 2000, BudgetConfig()).allowed)

        // 达到每集上限后不再放行
        val full = listOf(SwitchEvent(t0, "auto"), SwitchEvent(t0 + 200_000, "auto"))
        val limited = SwitchBudgetRules.evaluateSwitch(full, t0 + 400_000, BudgetConfig())
        assertFalse(limited.allowed)
        assertEquals("limit", limited.reason)
    }

    @Test
    fun `排序时未冷却的高分优先`() {
        val healthy = HealthVerdict(false, 0.9)
        val mid = HealthVerdict(false, 0.6)
        val cooled = HealthVerdict(true, -1.0)
        assertTrue(HealthRules.compareRank(healthy, cooled) < 0)
        assertTrue(HealthRules.compareRank(healthy, mid) < 0)
        assertTrue(HealthRules.compareRank(cooled, mid) > 0)
    }
}
