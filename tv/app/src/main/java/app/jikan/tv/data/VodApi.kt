package app.jikan.tv.data

import app.jikan.tv.model.Episode
import app.jikan.tv.model.PlayLine
import app.jikan.tv.model.Source
import app.jikan.tv.model.VodDetail
import app.jikan.tv.model.VodItem
import org.json.JSONObject
import java.net.URLEncoder

// 采集站标准接口（苹果 CMS）：搜索 / 详情 / 播放列表解析。全部是纯函数，可直接单测。
object VodApi {
    private const val SEARCH_PATH = "/api.php/provide/vod/?ac=videolist&wd="
    private const val PAGE_PATH = "/api.php/provide/vod/?ac=videolist&wd={query}&pg={page}"
    private const val DETAIL_PATH = "/api.php/provide/vod/?ac=videolist&ids="
    private const val SEP = "\$\$\$"

    fun searchUrl(source: Source, query: String): String =
        source.api.trimEnd('/') + SEARCH_PATH + encode(query)

    fun searchPageUrl(source: Source, query: String, page: Int): String =
        source.api.trimEnd('/') + PAGE_PATH.replace("{query}", encode(query)).replace("{page}", page.toString())

    fun detailUrl(source: Source, id: String): String =
        (source.detail ?: source.api).trimEnd('/') + DETAIL_PATH + encode(id)

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    // 和 Web 端一致：去掉空白与标点、转小写，用于同名判断
    fun normalizeTitle(name: String): String = name.replace(Regex("[\\s\\p{P}]"), "").lowercase()

    fun pageCount(body: String): Int =
        runCatching { JSONObject(body).optInt("pagecount", 1) }.getOrDefault(1)

    fun parseSearch(body: String, source: Source): List<VodItem> {
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return emptyList()
        val list = root.optJSONArray("list") ?: return emptyList()
        val items = ArrayList<VodItem>(list.length())
        for (i in 0 until list.length()) {
            val obj = list.optJSONObject(i) ?: continue
            val item = itemOf(obj, source)
            if (item.id.isNotEmpty() && item.name.isNotEmpty()) items.add(item)
        }
        return items
    }

    fun parseDetail(body: String, source: Source): VodDetail? {
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return null
        val list = root.optJSONArray("list") ?: return null
        val obj = list.optJSONObject(0) ?: return null
        val lines = parsePlayLines(obj.optString("vod_play_from"), obj.optString("vod_play_url"))
        return VodDetail(
            id = obj.optString("vod_id"),
            name = obj.optString("vod_name"),
            pic = obj.optString("vod_pic"),
            remarks = obj.optString("vod_remarks"),
            year = obj.optString("vod_year"),
            type = obj.optString("type_name").ifEmpty { obj.optString("vod_class") },
            area = obj.optString("vod_area"),
            director = obj.optString("vod_director"),
            actors = obj.optString("vod_actor"),
            intro = stripHtml(obj.optString("vod_content").ifEmpty { obj.optString("vod_blurb") }),
            lines = lines,
            sourceKey = source.key,
            sourceName = source.name
        )
    }

    private fun itemOf(obj: JSONObject, source: Source) = VodItem(
        id = obj.optString("vod_id"),
        name = obj.optString("vod_name"),
        pic = obj.optString("vod_pic"),
        remarks = obj.optString("vod_remarks"),
        year = obj.optString("vod_year"),
        type = obj.optString("type_name").ifEmpty { obj.optString("vod_class") },
        area = obj.optString("vod_area"),
        sourceKey = source.key,
        sourceName = source.name
    )

    fun parsePlayLines(from: String, urls: String): List<PlayLine> {
        if (urls.isBlank()) return emptyList()
        val names = if (from.isBlank()) emptyList() else from.split(SEP)
        val groups = urls.split(SEP)
        val lines = ArrayList<PlayLine>()
        groups.forEachIndexed { index, group ->
            val episodes = ArrayList<Episode>()
            group.split("#").forEach { entry ->
                val sep = entry.indexOf('$')
                val name = if (sep >= 0) entry.substring(0, sep).trim() else ""
                val url = (if (sep >= 0) entry.substring(sep + 1) else entry).trim()
                if (url.startsWith("http", ignoreCase = true) || url.contains(".m3u8", ignoreCase = true)) {
                    episodes.add(Episode(name, url))
                }
            }
            if (episodes.isNotEmpty()) {
                val label = names.getOrNull(index)?.trim().orEmpty().ifEmpty { "线路${index + 1}" }
                lines.add(PlayLine(label, episodes))
            }
        }
        return lines
    }

    fun stripHtml(value: String): String =
        value.replace(Regex("<[^>]+>"), " ")
            .replace("&nbsp;", " ")
            .replace(Regex("\\s+"), " ")
            .trim()
}
