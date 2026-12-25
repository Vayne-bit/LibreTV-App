package app.jikan.tv.data

import app.jikan.tv.model.PlayLine
import app.jikan.tv.model.Source
import app.jikan.tv.model.VodDetail
import app.jikan.tv.model.VodItem
import app.jikan.tv.net.Http
import app.jikan.tv.playback.HealthRules
import app.jikan.tv.playback.SwitchIntel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext

// 聚合搜索、详情、换源候选。过滤规则与 Web 端 search_logic.js 一致：
// 标题归一化后只保留「以关键词开头」或拼音首字母命中的条目，避免采集站塞的热门推荐。
object VodRepository {
    private const val MAX_PAGES = 3
    private val headers = mapOf("Accept" to "application/json", "Accept-Language" to "zh-CN,zh;q=0.9")

    suspend fun search(query: String, sources: List<Source> = Sources.enabled()): List<VodItem> =
        withContext(Dispatchers.IO) {
            val target = VodApi.normalizeTitle(query)
            if (target.isEmpty() || sources.isEmpty()) return@withContext emptyList()
            val groups = coroutineScope {
                sources.map { source -> async { searchSource(source, query) } }.awaitAll()
            }
            groups.flatten()
                .filter { matches(it.name, target, query) }
                .distinctBy { it.sourceKey + ":" + it.id }
        }

    private fun matches(title: String, target: String, query: String): Boolean {
        val key = VodApi.normalizeTitle(title)
        if (key.isEmpty()) return false
        if (key.startsWith(target)) return true
        return Pinyin.matches(title, query)
    }

    fun searchSource(source: Source, query: String): List<VodItem> {
        val first = Http.get(VodApi.searchUrl(source, query), headers, 12) ?: return emptyList()
        val items = VodApi.parseSearch(first, source).toMutableList()
        val pages = VodApi.pageCount(first).coerceAtMost(MAX_PAGES)
        for (page in 2..pages) {
            val body = Http.get(VodApi.searchPageUrl(source, query, page), headers, 12) ?: break
            val extra = VodApi.parseSearch(body, source)
            if (extra.isEmpty()) break
            items.addAll(extra)
        }
        return items
    }

    suspend fun detail(sourceKey: String, id: String): VodDetail? = withContext(Dispatchers.IO) {
        val source = Sources.byKey(sourceKey) ?: return@withContext null
        val body = Http.get(VodApi.detailUrl(source, id), headers, 15) ?: return@withContext null
        VodApi.parseDetail(body, source)
    }

    suspend fun detail(item: VodItem): VodDetail? = detail(item.sourceKey, item.id)

    // 换源候选：其它源里的同名条目。排序先看健康分（冷却中的排最后），再看集数是否够
    suspend fun alternatives(title: String, excludeKey: String, workId: String, episodeIndex: Int): List<VodDetail> =
        withContext(Dispatchers.IO) {
            val target = VodApi.normalizeTitle(title)
            if (target.isEmpty()) return@withContext emptyList()
            val sources = Sources.enabled().filter { it.key != excludeKey }
            val found = coroutineScope {
                sources.map { source ->
                    async {
                        val hit = searchSource(source, title).firstOrNull {
                            VodApi.normalizeTitle(it.name) == target
                        } ?: return@async null
                        val body = Http.get(VodApi.detailUrl(source, hit.id), headers, 15) ?: return@async null
                        val detail = VodApi.parseDetail(body, source) ?: return@async null
                        if (detail.lines.isEmpty()) null else detail
                    }
                }.awaitAll().filterNotNull()
            }
            found.sortedWith(Comparator { a, b ->
                val va = SwitchIntel.healthOf(a.sourceKey, workId)
                val vb = SwitchIntel.healthOf(b.sourceKey, workId)
                val byHealth = HealthRules.compareRank(va, vb)
                if (byHealth != 0) return@Comparator byHealth
                val coverA = if (a.episodeCount() > episodeIndex) 0 else 1
                val coverB = if (b.episodeCount() > episodeIndex) 0 else 1
                if (coverA != coverB) return@Comparator coverA - coverB
                b.episodeCount() - a.episodeCount()
            })
        }

    fun preferredLine(lines: List<PlayLine>): Int {
        val index = lines.indexOfFirst { line ->
            line.name.contains("m3u8", true) || line.episodes.all { it.url.contains(".m3u8", true) }
        }
        return if (index >= 0) index else 0
    }
}
