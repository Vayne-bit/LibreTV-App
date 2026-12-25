package app.jikan.tv.storage

import android.content.Context
import android.content.SharedPreferences
import app.jikan.tv.data.Sources
import app.jikan.tv.model.FavoriteEntry
import app.jikan.tv.model.HistoryEntry
import app.jikan.tv.model.Source
import org.json.JSONArray
import org.json.JSONObject

// 本地存储：电视端不依赖账号，全部走 SharedPreferences（JSON 存复杂结构）。
object Store {
    private const val PREF = "jikan_tv"
    private const val HISTORY_LIMIT = 200
    private var prefs: SharedPreferences? = null

    fun init(context: Context) {
        if (prefs == null) prefs = context.applicationContext.getSharedPreferences(PREF, Context.MODE_PRIVATE)
    }

    private fun p(): SharedPreferences = prefs ?: error("Store.init 未调用")

    var hasInitialized: Boolean
        get() = p().getBoolean("hasInitialized", false)
        set(value) { p().edit().putBoolean("hasInitialized", value).apply() }

    var accent: String
        get() = p().getString("accent", "rose") ?: "rose"
        set(value) { p().edit().putString("accent", value).apply() }

    // 0 标准 / 1 大号 / 2 特大号
    var fontSize: Int
        get() = p().getInt("fontSize", 0)
        set(value) { p().edit().putInt("fontSize", value).apply() }

    // 0 SurfaceView / 1 TextureView（部分老电视/乐视需要 TextureView）
    var surfaceMode: Int
        get() = p().getInt("surfaceMode", 0)
        set(value) { p().edit().putInt("surfaceMode", value).apply() }

    // 0 自动 / 1 浅 / 2 深
    var bufferDepth: Int
        get() = p().getInt("bufferDepth", 0)
        set(value) { p().edit().putInt("bufferDepth", value).apply() }

    // 画面比例：0 适应 / 1 铺满（裁切）/ 2 拉伸
    var aspectMode: Int
        get() = p().getInt("aspectMode", 0)
        set(value) { p().edit().putInt("aspectMode", value).apply() }

    // 上次停留的根页面，主题/字号重建后回到原处
    var lastRoot: String
        get() = p().getString("lastRoot", "home:recommend") ?: "home:recommend"
        set(value) { p().edit().putString("lastRoot", value).apply() }

    var enabledSourceKeys: Set<String>
        get() {
            val stored = p().getStringSet("enabledSources", null) ?: return Sources.builtIn.map { it.key }.toSet()
            return stored.toSet()
        }
        set(value) { p().edit().putStringSet("enabledSources", HashSet(value)).apply() }

    var customSources: List<Source>
        get() {
            val raw = p().getString("customSources", "[]") ?: "[]"
            return runCatching {
                val array = JSONArray(raw)
                (0 until array.length()).mapNotNull { index ->
                    val obj = array.optJSONObject(index) ?: return@mapNotNull null
                    val api = obj.optString("api")
                    if (api.isBlank()) return@mapNotNull null
                    Source(
                        key = obj.optString("key"),
                        name = obj.optString("name").ifBlank { api },
                        api = api,
                        detail = obj.optString("detail").ifBlank { null }
                    )
                }
            }.getOrDefault(emptyList())
        }
        set(value) {
            val array = JSONArray()
            value.forEach { source ->
                array.put(JSONObject().apply {
                    put("key", source.key)
                    put("name", source.name)
                    put("api", source.api)
                    put("detail", source.detail ?: "")
                })
            }
            p().edit().putString("customSources", array.toString()).apply()
        }

    var history: List<HistoryEntry>
        get() = runCatching {
            val array = JSONArray(p().getString("history", "[]") ?: "[]")
            (0 until array.length()).mapNotNull { index ->
                val obj = array.optJSONObject(index) ?: return@mapNotNull null
                HistoryEntry(
                    title = obj.optString("title"),
                    sourceKey = obj.optString("sourceKey"),
                    sourceName = obj.optString("sourceName"),
                    vodId = obj.optString("vodId"),
                    cover = obj.optString("cover"),
                    episodeIndex = obj.optInt("episodeIndex", 0),
                    positionMs = obj.optLong("positionMs", 0),
                    durationMs = obj.optLong("durationMs", 0),
                    updatedAt = obj.optLong("updatedAt", 0)
                )
            }.filter { it.title.isNotBlank() }
        }.getOrDefault(emptyList())
        set(value) {
            val array = JSONArray()
            value.take(HISTORY_LIMIT).forEach { item ->
                array.put(JSONObject().apply {
                    put("title", item.title)
                    put("sourceKey", item.sourceKey)
                    put("sourceName", item.sourceName)
                    put("vodId", item.vodId)
                    put("cover", item.cover)
                    put("episodeIndex", item.episodeIndex)
                    put("positionMs", item.positionMs)
                    put("durationMs", item.durationMs)
                    put("updatedAt", item.updatedAt)
                })
            }
            p().edit().putString("history", array.toString()).apply()
        }

    fun upsertHistory(entry: HistoryEntry) {
        val list = history.filterNot { it.title == entry.title }.toMutableList()
        list.add(0, entry)
        history = list.sortedByDescending { it.updatedAt }
    }

    fun removeHistory(title: String) {
        history = history.filterNot { it.title == title }
    }

    var favorites: List<FavoriteEntry>
        get() = runCatching {
            val array = JSONArray(p().getString("favorites", "[]") ?: "[]")
            (0 until array.length()).mapNotNull { index ->
                val obj = array.optJSONObject(index) ?: return@mapNotNull null
                FavoriteEntry(
                    title = obj.optString("title"),
                    sourceKey = obj.optString("sourceKey"),
                    sourceName = obj.optString("sourceName"),
                    vodId = obj.optString("vodId"),
                    cover = obj.optString("cover"),
                    year = obj.optString("year"),
                    updatedAt = obj.optLong("updatedAt", 0)
                )
            }.filter { it.title.isNotBlank() }
        }.getOrDefault(emptyList())
        set(value) {
            val array = JSONArray()
            value.forEach { item ->
                array.put(JSONObject().apply {
                    put("title", item.title)
                    put("sourceKey", item.sourceKey)
                    put("sourceName", item.sourceName)
                    put("vodId", item.vodId)
                    put("cover", item.cover)
                    put("year", item.year)
                    put("updatedAt", item.updatedAt)
                })
            }
            p().edit().putString("favorites", array.toString()).apply()
        }

    fun isFavorite(title: String): Boolean = favorites.any { it.title == title }

    // 返回 true 表示加入收藏，false 表示取消
    fun toggleFavorite(entry: FavoriteEntry): Boolean {
        val existing = favorites.firstOrNull { it.title == entry.title }
        return if (existing != null) {
            favorites = favorites.filterNot { it.title == entry.title }
            false
        } else {
            favorites = listOf(entry) + favorites
            true
        }
    }

    var switchIntel: String
        get() = p().getString("switchIntelV1", "") ?: ""
        set(value) { p().edit().putString("switchIntelV1", value).apply() }

    fun clearLocalData() {
        val keepSource = p().getStringSet("enabledSources", null)
        p().edit().clear().apply()
        if (keepSource != null) p().edit().putStringSet("enabledSources", HashSet(keepSource)).apply()
        hasInitialized = true
    }
}
