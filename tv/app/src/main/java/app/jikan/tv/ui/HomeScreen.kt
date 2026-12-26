package app.jikan.tv.ui

import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.data.DoubanApi
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.DoubanItem
import app.jikan.tv.model.HistoryEntry
import app.jikan.tv.model.VodItem
import app.jikan.tv.storage.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 首页：全宽 Hero + 横排豆瓣榜单。卡片点进去统一是「搜索该片名」，
// 因为豆瓣条目没有片源直链，必须回到采集源里找同名条目。
class HomeScreen(private val nav: Navigator) : Screen {
    override val key = "home:recommend"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()

    private val heroFrame: FrameLayout
    private val rowsBox: LinearLayout
    private var heroTitle = ""

    private data class Row(val title: String, val type: String, val tag: String, val sort: String = "recommend")

    private val rows = listOf(
        Row("热门电影", "movie", "热门"),
        Row("热门剧集", "tv", "热门"),
        Row("高分佳作", "movie", "豆瓣高分", "rank"),
        Row("国产剧", "tv", "国产剧"),
        Row("热门动漫", "tv", "日本动画"),
        Row("热门综艺", "tv", "综艺"),
        Row("最新电影", "movie", "最新", "time"),
        Row("美剧", "tv", "美剧"),
        Row("韩剧", "tv", "韩剧")
    )

    init {
        val scroll = ScrollView(ctx).apply {
            isFillViewport = true
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        val column = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, Theme.px(ctx, 36f))
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))

        heroFrame = FrameLayout(ctx)
        column.addView(heroFrame, LinearLayout.LayoutParams(-1, Theme.px(ctx, 400f)))

        rowsBox = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        column.addView(rowsBox, LinearLayout.LayoutParams(-1, -2))
        view = scroll
        load()
    }

    private fun load() {
        scope.launch {
            val data = withContext(Dispatchers.IO) {
                coroutineScope {
                    rows.map { row -> async { row to DoubanApi.row(row.type, row.tag, row.sort, 0, 18) } }.awaitAll()
                }
            }
            data.forEach { (_, items) -> Suggest.addAll(items.map { it.title }) }
            val hotMovies = data.firstOrNull { it.first.title == "热门电影" }?.second.orEmpty()
            val hotTvs = data.firstOrNull { it.first.title == "热门剧集" }?.second.orEmpty()
            renderHero(hotMovies)
            rowsBox.removeAllViews()
            addContinueRow()
            val ranked = ArrayList<DoubanItem>()
            for (i in 0 until 5) {
                hotMovies.getOrNull(i)?.let { ranked.add(it) }
                hotTvs.getOrNull(i)?.let { ranked.add(it) }
            }
            if (ranked.size >= 3) rowsBox.addView(section("热播榜", ranked, ranked = true))
            data.forEach { (row, items) ->
                if (items.isNotEmpty()) rowsBox.addView(section(row.title, items))
            }
        }
    }

    private fun renderHero(items: List<DoubanItem>) {
        heroFrame.removeAllViews()
        val item = items.firstOrNull()
        if (item == null) {
            heroFrame.addView(Widgets.text(ctx, "暂时没有加载到推荐内容", 17f, Theme.TEXT_MUTED), FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
            return
        }
        heroTitle = item.title
        val backdrop = ImageView(ctx).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
        heroFrame.addView(backdrop, FrameLayout.LayoutParams(-1, -1))
        ImageLoader.load(item.cover, backdrop)
        heroFrame.addView(Widgets.scrim(ctx), FrameLayout.LayoutParams(-1, -1))

        val info = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.BOTTOM
            setPadding(Theme.px(ctx, 56f), 0, Theme.px(ctx, 56f), Theme.px(ctx, 40f))
        }
        heroFrame.addView(info, FrameLayout.LayoutParams(-1, -1))
        info.addView(Widgets.text(ctx, "热门电影", 14f, Theme.accent, bold = true))
        info.addView(
            Widgets.text(ctx, item.title, 46f, Color.parseColor("#f4f1ea"), bold = true).apply {
                typeface = Theme.display()
                setPadding(0, Theme.px(ctx, 10f), 0, 0)
            }
        )
        val meta = listOfNotNull(item.rate.takeIf { it.isNotEmpty() }?.let { "$it 分" }, item.year.takeIf { it.isNotEmpty() })
            .joinToString("　·　")
        if (meta.isNotEmpty()) {
            info.addView(Widgets.text(ctx, meta, 15f, Color.parseColor("#B8FFFFFF")).apply {
                setPadding(0, Theme.px(ctx, 10f), 0, 0)
            })
        }
        // 年份 · 地区 · 类型：豆瓣详情异步补齐，拿不到就不显示
        val factsView = Widgets.text(ctx, "", 14f, Color.parseColor("#99FFFFFF"))
        factsView.visibility = View.GONE
        info.addView(factsView, LinearLayout.LayoutParams(-2, -2).apply { topMargin = Theme.px(ctx, 6f) })
        val heroToken = heroTitle
        scope.launch {
            val detail = withContext(Dispatchers.IO) { DoubanApi.detail(item.id, "movie", 0) }
            if (detail != null && heroTitle == heroToken) {
                val facts = listOf(detail.year, detail.countries.firstOrNull().orEmpty(), detail.genres.take(2).joinToString(" / "))
                    .filter { it.isNotBlank() }.joinToString(" · ")
                if (facts.isNotBlank()) {
                    factsView.text = facts
                    factsView.visibility = View.VISIBLE
                }
            }
        }
        val actions = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 20f), 0, 0) }
        actions.addView(
            Widgets.pill(ctx, "搜索播放", primary = true) { search(item.title) }.apply { tag = "home-play" }
        )
        actions.addView(View(ctx), LinearLayout.LayoutParams(Theme.px(ctx, 12f), 1))
        actions.addView(Widgets.pill(ctx, "换一部", primary = false) {
            heroFrame.postDelayed({ renderHero(items.drop(1) + items.take(1)) }, 120)
        })
        info.addView(actions)
        // 进首页把焦点落在主按钮上，否则遥控器第一个方向键会落在看不见的滚动容器里
        heroFrame.post { heroFrame.findViewWithTag<View>("home-play")?.requestFocus() }
    }

    private fun addContinueRow() {
        val entries = Store.history.sortedByDescending { it.updatedAt }.take(6)
        if (entries.isEmpty()) return
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, Theme.px(ctx, 22f), 0, 0)
        }
        box.addView(
            Widgets.rowTitle(ctx, "继续观看"),
            LinearLayout.LayoutParams(-1, -2).apply {
                leftMargin = Theme.px(ctx, 56f)
                rightMargin = Theme.px(ctx, 56f)
            }
        )
        val track = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        entries.forEach { entry ->
            val percent = if (entry.durationMs > 0) ((entry.positionMs * 100) / entry.durationMs).toInt().coerceIn(0, 100) else 0
            track.addView(
                Widgets.landscapeCard(
                    ctx = ctx,
                    title = entry.title,
                    subtitle = "第 ${entry.episodeIndex + 1} 集 · 已看 $percent%",
                    cover = entry.cover,
                    width = Theme.px(ctx, 236f)
                ) { resumeHistory(entry) },
                LinearLayout.LayoutParams(Theme.px(ctx, 244f), -2).apply { rightMargin = Theme.px(ctx, 10f) }
            )
        }
        val horizontal = HorizontalScrollView(ctx).apply {
            isHorizontalScrollBarEnabled = false
            clipToPadding = false
            addView(track)
        }
        box.addView(horizontal, LinearLayout.LayoutParams(-1, -2).apply {
            leftMargin = Theme.px(ctx, 56f)
            topMargin = Theme.px(ctx, 10f)
        })
        rowsBox.addView(box)
    }

    private fun resumeHistory(entry: HistoryEntry) {
        val item = VodItem(
            id = entry.vodId,
            name = entry.title,
            pic = entry.cover,
            sourceKey = entry.sourceKey,
            sourceName = entry.sourceName
        )
        scope.launch {
            val detail = withContext(Dispatchers.IO) { VodRepository.detail(item) } ?: return@launch
            if (detail.lines.isEmpty()) return@launch
            val line = VodRepository.preferredLine(detail.lines)
            val episode = entry.episodeIndex.coerceIn(0, (detail.lines[line].episodes.size - 1).coerceAtLeast(0))
            nav.push(PlayerScreen(nav, detail, line, episode, entry.positionMs))
        }
    }

    private fun section(title: String, items: List<DoubanItem>, ranked: Boolean = false): View {
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, Theme.px(ctx, 22f), 0, 0)
        }
        box.addView(
            Widgets.rowTitle(ctx, title, "更多") {
                nav.push(ChannelScreen(nav, channelKeyOf(title)))
            },
            LinearLayout.LayoutParams(-1, -2).apply {
                leftMargin = Theme.px(ctx, 56f)
                rightMargin = Theme.px(ctx, 56f)
            }
        )
        val track = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        items.forEachIndexed { index, item ->
            track.addView(
                Widgets.posterCard(
                    ctx = ctx,
                    title = item.title,
                    subtitle = item.subtitle.ifEmpty { item.year },
                    cover = item.cover,
                    rating = item.rate,
                    badge = if (item.isNew) "新上线" else "",
                    rank = if (ranked) index + 1 else 0,
                    width = Theme.px(ctx, 148f)
                ) { search(item.title) },
                LinearLayout.LayoutParams(Theme.px(ctx, 156f), -2).apply { rightMargin = Theme.px(ctx, 10f) }
            )
        }
        val horizontal = HorizontalScrollView(ctx).apply {
            isHorizontalScrollBarEnabled = false
            clipToPadding = false
            addView(track)
        }
        box.addView(horizontal, LinearLayout.LayoutParams(-1, -2).apply {
            leftMargin = Theme.px(ctx, 56f)
            topMargin = Theme.px(ctx, 10f)
        })
        return box
    }

    private fun channelKeyOf(title: String): String = when (title) {
        "热门电影", "高分佳作", "最新电影" -> "movie"
        "国产剧", "美剧", "韩剧" -> "tv"
        "热门动漫" -> "anime"
        "热门综艺" -> "variety"
        else -> "tv"
    }

    private fun search(title: String) {
        nav.push(SearchScreen(nav, title))
    }

    override fun onHidden() {
        // 页面被替换时不取消已发请求：滚动回来还有缓存可用，取消反而会闪空
    }

    fun release() {
        scope.cancel()
    }
}
