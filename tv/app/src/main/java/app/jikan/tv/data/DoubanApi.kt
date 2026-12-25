package app.jikan.tv.data

import app.jikan.tv.model.DoubanDetail
import app.jikan.tv.model.DoubanItem
import app.jikan.tv.net.Http
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

// 豆瓣接口：列表用 search_subjects（和 Web 端同一套参数），详情用 rexxar v2。
// 电视端没有 GMS，也不走 WebView，直接 OkHttp 请求；失败就返回空列表由 UI 降级。
object DoubanApi {
    private const val OLD_LIST = "https://movie.douban.com/j/search_subjects"
    private const val NEW_LIST = "https://movie.douban.com/j/new_search_subjects"
    private const val REXXAR = "https://m.douban.com/rexxar/api/v2"

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    private val headers = mapOf(
        "Referer" to "https://movie.douban.com/",
        "Accept" to "application/json, text/plain, */*",
        "Accept-Language" to "zh-CN,zh;q=0.9"
    )

    private val rexxarHeaders = mapOf(
        "Referer" to "https://m.douban.com/",
        "Accept" to "application/json, text/plain, */*",
        "Accept-Language" to "zh-CN,zh;q=0.9",
        "X-Requested-With" to "XMLHttpRequest"
    )

    // 首页横排：type=movie/tv + tag + sort
    fun row(type: String, tag: String, sort: String = "recommend", start: Int = 0, limit: Int = 18): List<DoubanItem> {
        val url = "$OLD_LIST?type=$type&tag=${encode(tag)}&sort=$sort&page_limit=$limit&page_start=$start"
        val body = Http.get(url, headers) ?: return emptyList()
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return emptyList()
        val array = root.optJSONArray("subjects") ?: return emptyList()
        return (0 until array.length()).mapNotNull { index ->
            val obj = array.optJSONObject(index) ?: return@mapNotNull null
            itemOf(obj, if (type == "movie") "电影" else "剧集")
        }
    }

    // 频道列表：tags 可为空；genres / countries / yearRange 对应 Web 端的 genres、countries、year_range
    fun channel(
        tags: String,
        sort: String,
        start: Int,
        genres: String = "",
        countries: String = "",
        yearRange: String = ""
    ): List<DoubanItem> {
        val builder = StringBuilder("$NEW_LIST?sort=$sort&range=0,10&tags=${encode(tags)}&start=$start")
        if (genres.isNotEmpty()) builder.append("&genres=").append(encode(genres))
        if (countries.isNotEmpty()) builder.append("&countries=").append(encode(countries))
        if (yearRange.isNotEmpty()) builder.append("&year_range=").append(encode(yearRange))
        val url = builder.toString()
        val body = Http.get(url, headers) ?: return emptyList()
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return emptyList()
        val array = root.optJSONArray("data") ?: root.optJSONArray("subjects") ?: return emptyList()
        return (0 until array.length()).mapNotNull { index ->
            val obj = array.optJSONObject(index) ?: return@mapNotNull null
            itemOf(obj, "")
        }
    }

    private fun itemOf(obj: JSONObject, kind: String): DoubanItem? {
        val id = obj.optString("id")
        val title = obj.optString("title")
        if (id.isEmpty() || title.isEmpty()) return null
        val rate = obj.optString("rate")
        return DoubanItem(
            id = id,
            title = title,
            year = obj.optString("year"),
            rate = if (rate == "0" || rate.isBlank()) "" else rate,
            cover = obj.optString("cover"),
            subtitle = obj.optString("subtitle"),
            isNew = obj.optBoolean("is_new", false),
            kind = kind
        )
    }

    // 按片名找豆瓣条目：同名优先，年份差越小越好，评分略作加权
    fun findSubject(title: String, year: String): String? {
        val name = VodApi.normalizeTitle(title)
        if (name.isEmpty()) return null
        val body = Http.get("$NEW_LIST?sort=U&range=0,10&tags=&start=0&q=${encode(title)}", headers) ?: return null
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return null
        val array = root.optJSONArray("data") ?: return null
        var bestId: String? = null
        var bestScore = 0.0
        for (i in 0 until array.length()) {
            val obj = array.optJSONObject(i) ?: continue
            val id = obj.optString("id")
            val itemName = VodApi.normalizeTitle(obj.optString("title"))
            if (id.isEmpty() || itemName.isEmpty()) continue
            var score = when {
                itemName == name -> 100.0
                itemName.startsWith(name) || name.startsWith(itemName) -> 70.0
                itemName.contains(name) || name.contains(itemName) -> 50.0
                else -> 0.0
            }
            if (score <= 0) continue
            val itemYear = obj.optString("year")
            if (itemYear.isNotEmpty() && year.isNotEmpty()) {
                val diff = kotlin.math.abs((itemYear.toIntOrNull() ?: 0) - (year.toIntOrNull() ?: 0))
                score += when {
                    diff == 0 -> 30.0
                    diff == 1 -> 15.0
                    diff > 2 -> -20.0
                    else -> 0.0
                }
            }
            obj.optString("rate").toDoubleOrNull()?.let { score += it * 0.5 }
            if (score > bestScore) {
                bestScore = score
                bestId = id
            }
        }
        return if (bestScore >= 50) bestId else null
    }

    // 详情：先按剧集猜 tv，失败再换 movie（同名电影/剧集都能兜住）
    fun detail(id: String, kind: String, episodes: Int): DoubanDetail? {
        val kinds = when {
            kind == "tv" || kind == "movie" -> listOf(kind, if (kind == "tv") "movie" else "tv")
            episodes > 1 -> listOf("tv", "movie")
            else -> listOf("movie", "tv")
        }
        for (candidate in kinds) {
            val body = Http.get("$REXXAR/$candidate/$id", rexxarHeaders, timeoutSec = 12) ?: continue
            val obj = runCatching { JSONObject(body) }.getOrNull() ?: continue
            if (obj.optString("title").isNotEmpty()) return parseDetail(obj, candidate)
        }
        return null
    }

    private fun parseDetail(obj: JSONObject, kind: String): DoubanDetail {
        val rating = obj.optJSONObject("rating")
        fun names(key: String): List<String> {
            val array = obj.optJSONArray(key) ?: return emptyList()
            return (0 until array.length()).mapNotNull { i ->
                array.optJSONObject(i)?.optString("name")?.takeIf { it.isNotEmpty() }
            }
        }
        fun strings(key: String): List<String> {
            val array: JSONArray = obj.optJSONArray(key) ?: return emptyList()
            return (0 until array.length()).mapNotNull { i -> array.optString(i).takeIf { it.isNotEmpty() } }
        }
        return DoubanDetail(
            id = obj.optString("id"),
            kind = kind,
            title = obj.optString("title"),
            year = obj.optString("year"),
            rate = rating?.optDouble("value", 0.0) ?: 0.0,
            ratingCount = rating?.optInt("count", 0) ?: 0,
            genres = strings("genres"),
            countries = strings("countries"),
            intro = obj.optString("intro").trim(),
            directors = names("directors"),
            actors = names("actors"),
            cover = obj.optString("cover_url").ifEmpty {
                obj.optJSONObject("pic")?.optString("large").orEmpty()
            },
            episodesCount = obj.optInt("episodes_count", 0)
        )
    }
}
