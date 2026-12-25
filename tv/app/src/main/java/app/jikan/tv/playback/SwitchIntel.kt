package app.jikan.tv.playback

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.pow

// 换源规则（与 Web 端 public/js/switch_intel.js 同源）：
// 四维健康分 + 时间衰减、自动换源预算、失败冷却。纯函数部分可单测。
enum class FailureKind(val wire: String) {
    CATALOGUE("catalogue"),
    PROBE("probe"),
    FIRST_SEGMENT("first-segment"),
    STALL("stall"),
    ALIGNMENT("alignment");

    companion object {
        fun fromWire(value: String?): FailureKind? = values().firstOrNull { it.wire == value } ?: STALL
    }
}

data class FailureCounts(
    val catalogue: Int = 0,
    val probe: Int = 0,
    val firstSegment: Int = 0,
    val stall: Int = 0,
    val alignment: Int = 0
) {
    fun total(): Int = catalogue + probe + firstSegment + stall + alignment

    fun plus(kind: FailureKind): FailureCounts = when (kind) {
        FailureKind.CATALOGUE -> copy(catalogue = catalogue + 1)
        FailureKind.PROBE -> copy(probe = probe + 1)
        FailureKind.FIRST_SEGMENT -> copy(firstSegment = firstSegment + 1)
        FailureKind.STALL -> copy(stall = stall + 1)
        FailureKind.ALIGNMENT -> copy(alignment = alignment + 1)
    }
}

data class HealthEntry(
    val sourceKey: String,
    val success: Int = 0,
    val failure: FailureCounts = FailureCounts(),
    val startupSeconds: Double? = null,
    val playSeconds: Double = 0.0,
    val stallSeconds: Double = 0.0,
    val qualityRank: Int? = null,
    val lastSuccessAt: Long = 0L,
    val lastFailureAt: Long = 0L,
    val lastFailureKind: FailureKind? = null,
    val score: Double = 0.0,
    val scoredAt: Long = 0L,
    val cooldownUntil: Long = 0L
)

data class HealthVerdict(val cooled: Boolean, val rank: Double)

data class HealthWeights(
    val availability: Double = 0.40,
    val stability: Double = 0.35,
    val speed: Double = 0.15,
    val quality: Double = 0.10
)

data class HealthConfig(
    val halfLifeDays: Double = 7.0,
    val baseline: Double = 0.5,
    val slowStartupSec: Double = 8.0,
    val playFloorSec: Double = 5.0,
    val weights: HealthWeights = HealthWeights()
)

object HealthRules {
    private const val DAY_MS = 86_400_000.0

    fun scoreOf(entry: HealthEntry, at: Long, cfg: HealthConfig): Double {
        val ageDays = max(0.0, (at - entry.scoredAt).toDouble()) / DAY_MS
        val decay = 0.5.pow(ageDays / cfg.halfLifeDays)
        val total = entry.failure.total()
        val availability = (entry.success + 1).toDouble() / (entry.success + total + 2).toDouble()
        val stability = 1.0 - clamp01(entry.stallSeconds / max(entry.playSeconds, cfg.playFloorSec))
        val speed = entry.startupSeconds?.let { 1.0 - clamp01(it / cfg.slowStartupSec) } ?: 0.5
        val quality = entry.qualityRank?.let { clamp01(it / 4.0) } ?: 0.5
        val w = cfg.weights
        val raw = clamp01(
            w.availability * availability +
                w.stability * stability +
                w.speed * speed +
                w.quality * quality
        )
        return clamp01(decay * raw + (1 - decay) * cfg.baseline)
    }

    fun verdictOf(entry: HealthEntry, at: Long, cfg: HealthConfig): HealthVerdict {
        val cooled = entry.cooldownUntil > at
        return HealthVerdict(cooled, if (cooled) -1.0 else scoreOf(entry, at, cfg))
    }

    fun compareRank(a: HealthVerdict, b: HealthVerdict): Int {
        val cooledDiff = (if (a.cooled) 1 else 0) - (if (b.cooled) 1 else 0)
        if (cooledDiff != 0) return cooledDiff
        return b.rank.compareTo(a.rank)
    }

    fun withFailure(
        entry: HealthEntry,
        kind: FailureKind,
        at: Long,
        cfg: HealthConfig,
        cooldownSec: Double
    ): HealthEntry {
        val next = entry.copy(
            failure = entry.failure.plus(kind),
            lastFailureAt = at,
            lastFailureKind = kind,
            cooldownUntil = at + (cooldownSec * 1000).toLong()
        )
        return next.copy(score = scoreOf(next, at, cfg), scoredAt = at)
    }

    fun withSuccess(
        entry: HealthEntry,
        at: Long,
        startupSeconds: Double?,
        qualityRank: Int?,
        cfg: HealthConfig
    ): HealthEntry {
        val blended = when {
            startupSeconds == null -> entry.startupSeconds
            entry.startupSeconds == null -> startupSeconds
            else -> entry.startupSeconds * 0.7 + startupSeconds * 0.3
        }
        val next = entry.copy(
            success = entry.success + 1,
            startupSeconds = blended,
            qualityRank = qualityRank ?: entry.qualityRank,
            lastSuccessAt = at,
            cooldownUntil = 0L,
            lastFailureKind = null
        )
        return next.copy(score = scoreOf(next, at, cfg), scoredAt = at)
    }

    private fun clamp01(value: Double): Double {
        if (!value.isFinite()) return 0.0
        return value.coerceIn(0.0, 1.0)
    }
}

data class SwitchEvent(val at: Long, val mode: String)

data class SwitchDecision(val allowed: Boolean, val reason: String?, val attempts: Int)

data class BudgetConfig(
    val maxSwitchesPerEpisode: Int = 2,
    val minIntervalSec: Double = 90.0,
    val failedSourceCooldownSec: Double = 300.0
)

object SwitchBudgetRules {
    fun evaluateSwitch(events: List<SwitchEvent>, at: Long, cfg: BudgetConfig): SwitchDecision {
        val auto = events.filter { it.mode == "auto" }
        val attempts = auto.size
        if (attempts >= cfg.maxSwitchesPerEpisode) return SwitchDecision(false, "limit", attempts)
        if (auto.isNotEmpty()) {
            val last = auto.maxOf { it.at }
            if (at - last < (cfg.minIntervalSec * 1000).toLong()) return SwitchDecision(false, "interval", attempts)
        }
        return SwitchDecision(true, null, attempts)
    }
}

object SwitchIntel {
    private const val GLOBAL_LIMIT = 128
    private const val WORK_LIMIT = 600
    private const val EVENT_LIMIT = 12
    private const val FLUSH_INTERVAL_MS = 5000L

    val healthConfig = HealthConfig()
    var budget = BudgetConfig()
    var clock: () -> Long = { System.currentTimeMillis() }
    var persist: ((String) -> Unit)? = null

    private val global = LinkedHashMap<String, HealthEntry>()
    private val works = LinkedHashMap<String, LinkedHashMap<String, HealthEntry>>()
    private val events = LinkedHashMap<String, MutableList<SwitchEvent>>()
    private var lastFlushAt = 0L

    fun workId(title: String, episode: Int): String {
        val key = title.replace(Regex("[\\s\\p{P}]"), "").lowercase()
        if (key.isEmpty()) return ""
        return "$key|$episode"
    }

    fun load(json: String?) {
        global.clear()
        works.clear()
        events.clear()
        if (json.isNullOrBlank()) return
        val root = runCatching { JSONObject(json) }.getOrNull() ?: return
        root.optJSONObject("sources")?.let { sources ->
            sources.keys().forEach { key ->
                sources.optJSONObject(key)?.let { global[key] = parseEntry(key, it) }
            }
        }
        root.optJSONObject("works")?.let { workRoot ->
            workRoot.keys().forEach { work ->
                val obj = workRoot.optJSONObject(work) ?: return@forEach
                val map = LinkedHashMap<String, HealthEntry>()
                obj.keys().forEach { key ->
                    obj.optJSONObject(key)?.let { map[key] = parseEntry(key, it) }
                }
                works[work] = map
            }
        }
        root.optJSONObject("events")?.let { eventRoot ->
            eventRoot.keys().forEach { work ->
                val array = eventRoot.optJSONArray(work) ?: return@forEach
                val list = ArrayList<SwitchEvent>()
                for (i in 0 until array.length()) {
                    val obj = array.optJSONObject(i) ?: continue
                    list.add(SwitchEvent(obj.optLong("at"), obj.optString("mode", "auto")))
                }
                if (list.isNotEmpty()) events[work] = list
            }
        }
    }

    fun toJson(): String {
        val root = JSONObject()
        val sources = JSONObject()
        global.forEach { (key, entry) -> sources.put(key, serializeEntry(entry)) }
        val workRoot = JSONObject()
        works.forEach { (work, map) ->
            val obj = JSONObject()
            map.forEach { (key, entry) -> obj.put(key, serializeEntry(entry)) }
            workRoot.put(work, obj)
        }
        val eventRoot = JSONObject()
        events.forEach { (work, list) ->
            val array = JSONArray()
            list.forEach { event -> array.put(JSONObject().put("at", event.at).put("mode", event.mode)) }
            eventRoot.put(work, array)
        }
        root.put("sources", sources)
        root.put("works", workRoot)
        root.put("events", eventRoot)
        return root.toString()
    }

    fun healthOf(sourceKey: String, work: String): HealthVerdict {
        if (sourceKey.isEmpty()) return HealthVerdict(false, healthConfig.baseline)
        val at = clock()
        val globalEntry = global[sourceKey]
        val workEntry = works[work]?.get(sourceKey)
        val entry = workEntry ?: globalEntry
        if (entry == null) return HealthVerdict(false, healthConfig.baseline)
        val verdict = HealthRules.verdictOf(entry, at, healthConfig)
        val globalCooled = globalEntry?.let { it.cooldownUntil > at } ?: false
        return if (globalCooled) HealthVerdict(true, -1.0) else verdict
    }

    fun rankFor(sourceKey: String, work: String): Double = healthOf(sourceKey, work).rank

    fun recordSuccess(sourceKey: String, work: String, startupMs: Long? = null, qualityRank: Int? = null) {
        if (sourceKey.isEmpty()) return
        val at = clock()
        val startupSeconds = startupMs?.takeIf { it > 0 }?.let { it / 1000.0 }
        val current = global[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
        global[sourceKey] = HealthRules.withSuccess(current, at, startupSeconds, qualityRank, healthConfig)
        if (work.isNotEmpty()) {
            val map = works.getOrPut(work) { LinkedHashMap() }
            val entry = map[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
            map[sourceKey] = HealthRules.withSuccess(entry, at, startupSeconds, qualityRank, healthConfig)
        }
        trim()
        scheduleFlush()
    }

    fun recordFailure(sourceKey: String, kind: FailureKind, work: String) {
        if (sourceKey.isEmpty()) return
        val at = clock()
        val current = global[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
        global[sourceKey] = HealthRules.withFailure(current, kind, at, healthConfig, budget.failedSourceCooldownSec)
        if (work.isNotEmpty()) {
            val map = works.getOrPut(work) { LinkedHashMap() }
            val entry = map[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
            map[sourceKey] = HealthRules.withFailure(entry, kind, at, healthConfig, budget.failedSourceCooldownSec)
        }
        trim()
        scheduleFlush()
    }

    fun addStall(sourceKey: String, work: String, seconds: Double) {
        if (sourceKey.isEmpty() || seconds <= 0) return
        val at = clock()
        global[sourceKey] = (global[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)).let {
            it.copy(stallSeconds = it.stallSeconds + seconds)
        }
        if (work.isNotEmpty()) {
            val map = works.getOrPut(work) { LinkedHashMap() }
            val entry = map[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
            map[sourceKey] = entry.copy(stallSeconds = entry.stallSeconds + seconds)
        }
        scheduleFlush()
    }

    fun addPlayTime(sourceKey: String, work: String, seconds: Double) {
        if (sourceKey.isEmpty() || seconds <= 0) return
        val at = clock()
        global[sourceKey] = (global[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)).let {
            it.copy(playSeconds = it.playSeconds + seconds)
        }
        if (work.isNotEmpty()) {
            val map = works.getOrPut(work) { LinkedHashMap() }
            val entry = map[sourceKey] ?: HealthEntry(sourceKey, scoredAt = at)
            map[sourceKey] = entry.copy(playSeconds = entry.playSeconds + seconds)
        }
        scheduleFlush()
    }

    fun evaluateAutoSwitch(work: String): SwitchDecision {
        val list = events[work] ?: emptyList()
        return SwitchBudgetRules.evaluateSwitch(list, clock(), budget)
    }

    fun recordAutoSwitch(work: String, sourceKey: String) {
        if (work.isEmpty()) return
        val list = events.getOrPut(work) { ArrayList() }
        list.add(SwitchEvent(clock(), "auto"))
        if (list.size > EVENT_LIMIT) {
            val trimmed = list.takeLast(EVENT_LIMIT)
            list.clear()
            list.addAll(trimmed)
        }
        if (events.size > WORK_LIMIT) {
            val excess = events.size - WORK_LIMIT
            events.keys.take(excess).forEach { events.remove(it) }
        }
        scheduleFlush(force = true)
    }

    fun budgetInfo(work: String): String {
        val list = events[work] ?: emptyList()
        val auto = list.count { it.mode == "auto" }
        return "$auto/${budget.maxSwitchesPerEpisode}"
    }

    fun flush() {
        persist?.invoke(toJson())
        lastFlushAt = clock()
    }

    private fun scheduleFlush(force: Boolean = false) {
        val at = clock()
        if (!force && at - lastFlushAt < FLUSH_INTERVAL_MS) return
        flush()
    }

    private fun trim() {
        if (global.size > GLOBAL_LIMIT) {
            global.keys.take(global.size - GLOBAL_LIMIT).forEach { global.remove(it) }
        }
        if (works.size > WORK_LIMIT) {
            works.keys.take(works.size - WORK_LIMIT).forEach { works.remove(it) }
        }
    }

    private fun serializeEntry(entry: HealthEntry): JSONObject = JSONObject().apply {
        put("success", entry.success)
        put("catalogue", entry.failure.catalogue)
        put("probe", entry.failure.probe)
        put("firstSegment", entry.failure.firstSegment)
        put("stall", entry.failure.stall)
        put("alignment", entry.failure.alignment)
        entry.startupSeconds?.let { put("startup", it) }
        put("play", entry.playSeconds)
        put("stalled", entry.stallSeconds)
        entry.qualityRank?.let { put("quality", it) }
        put("lastSuccess", entry.lastSuccessAt)
        put("lastFailure", entry.lastFailureAt)
        entry.lastFailureKind?.let { put("lastFailureKind", it.wire) }
        put("score", entry.score)
        put("scoredAt", entry.scoredAt)
        put("cooldownUntil", entry.cooldownUntil)
    }

    private fun parseEntry(key: String, obj: JSONObject): HealthEntry = HealthEntry(
        sourceKey = key,
        success = obj.optInt("success", 0),
        failure = FailureCounts(
            catalogue = obj.optInt("catalogue", 0),
            probe = obj.optInt("probe", 0),
            firstSegment = obj.optInt("firstSegment", 0),
            stall = obj.optInt("stall", 0),
            alignment = obj.optInt("alignment", 0)
        ),
        startupSeconds = if (obj.has("startup")) obj.optDouble("startup") else null,
        playSeconds = obj.optDouble("play", 0.0),
        stallSeconds = obj.optDouble("stalled", 0.0),
        qualityRank = if (obj.has("quality")) obj.optInt("quality") else null,
        lastSuccessAt = obj.optLong("lastSuccess", 0L),
        lastFailureAt = obj.optLong("lastFailure", 0L),
        lastFailureKind = obj.optString("lastFailureKind").takeIf { it.isNotEmpty() }?.let { FailureKind.fromWire(it) },
        score = obj.optDouble("score", 0.0),
        scoredAt = obj.optLong("scoredAt", 0L),
        cooldownUntil = obj.optLong("cooldownUntil", 0L)
    )
}
