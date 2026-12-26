package app.jikan.tv.ui

import android.view.View
import android.widget.HorizontalScrollView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.data.DoubanApi
import app.jikan.tv.model.DoubanItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 频道页：类型 / 地区 / 年份 / 排序 四行筛选 + 海报网格 + 加载更多。
// 电视端不做无限滚动（焦点到底再触发容易误触），改成明确的「加载更多」按钮。
class ChannelScreen(private val nav: Navigator, private val channelKey: String) : Screen {
    override val key = "home:$channelKey"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()

    private val filtersBox: LinearLayout
    private val gridBox: LinearLayout
    private val moreButton: View
    private val items = ArrayList<DoubanItem>()

    private var genre = ""
    private var country = ""
    private var year = ""
    private var sort = "U"
    private var start = 0
    private var loading = false
    private var done = false

    private val config = ChannelConfig.of(channelKey)

    init {
        val scroll = ScrollView(ctx).apply { setBackgroundColor(Theme.BG); isVerticalScrollBarEnabled = false }
        val column = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, Theme.px(ctx, 18f), 0, Theme.px(ctx, 40f))
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))

        column.addView(
            Widgets.text(ctx, config.label, 30f, Theme.TEXT, bold = true).apply {
                typeface = Theme.display()
                setPadding(Theme.px(ctx, 56f), 0, Theme.px(ctx, 56f), 0)
            }
        )
        filtersBox = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        column.addView(filtersBox, LinearLayout.LayoutParams(-1, -2).apply { topMargin = Theme.px(ctx, 14f) })

        gridBox = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 20f), Theme.px(ctx, 56f), 0)
        }
        column.addView(gridBox, LinearLayout.LayoutParams(-1, -2))

        moreButton = Widgets.pill(ctx, "加载更多", primary = false) { loadMore() }.apply {
            visibility = View.GONE
        }
        column.addView(moreButton, LinearLayout.LayoutParams(Theme.px(ctx, 150f), -2).apply {
            leftMargin = Theme.px(ctx, 56f)
            topMargin = Theme.px(ctx, 18f)
        })

        view = scroll
        renderFilters()
        loadMore()
    }

    private fun renderFilters() {
        filtersBox.removeAllViews()
        filtersBox.addView(chipRow("类型", listOf("" to "全部") + config.genres.map { it to it }, genre) { genre = it; reload() })
        filtersBox.addView(chipRow("地区", listOf("" to "全部") + ChannelConfig.countries.map { it to it }, country) { country = it; reload() })
        filtersBox.addView(chipRow("年份", listOf("" to "全部") + ChannelConfig.years, year) { year = it; reload() })
        filtersBox.addView(chipRow("排序", ChannelConfig.sorts, sort) { sort = it; reload() })
    }

    private fun chipRow(label: String, options: List<Pair<String, String>>, selected: String, onPick: (String) -> Unit): View {
        val row = Widgets.row(ctx).apply {
            setPadding(Theme.px(ctx, 56f), 0, 0, Theme.px(ctx, 8f))
        }
        row.addView(
            Widgets.text(ctx, label, 13f, Theme.TEXT_FAINT).apply {
                setPadding(0, 0, Theme.px(ctx, 14f), 0)
                gravity = android.view.Gravity.CENTER_VERTICAL
            },
            LinearLayout.LayoutParams(Theme.px(ctx, 52f), -1)
        )
        val track = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        options.forEach { (value, text) ->
            track.addView(
                Widgets.chip(ctx, text, value == selected) { onPick(value) },
                LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 8f) }
            )
        }
        row.addView(
            HorizontalScrollView(ctx).apply {
                isHorizontalScrollBarEnabled = false
                addView(track)
            },
            LinearLayout.LayoutParams(-1, -2)
        )
        return row
    }

    private fun reload() {
        items.clear()
        start = 0
        done = false
        gridBox.removeAllViews()
        renderFilters()
        loadMore()
    }

    private fun loadMore() {
        if (loading || done) return
        loading = true
        moreButton.visibility = View.GONE
        val pageStart = start
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                DoubanApi.channel(config.tags, sort, pageStart, genre, country, year)
            }
            Suggest.addAll(result.map { it.title })
            items.addAll(result)
            start += result.size
            if (result.size < 10) done = true
            renderGrid()
            loading = false
            moreButton.visibility = if (done || result.isEmpty()) View.GONE else View.VISIBLE
        }
    }

    private fun renderGrid() {
        gridBox.removeAllViews()
        if (items.isEmpty()) {
            gridBox.addView(Widgets.text(ctx, "没有加载到内容，换个筛选条件试试", 16f, Theme.TEXT_MUTED).apply {
                setPadding(0, Theme.px(ctx, 30f), 0, 0)
            })
            return
        }
        gridBox.addView(Widgets.text(ctx, "共 ${items.size} 部", 13f, Theme.TEXT_FAINT))
        val columns = 6
        items.chunked(columns).forEach { chunk ->
            val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
            chunk.forEach { item ->
                row.addView(
                    Widgets.posterCard(
                        ctx = ctx,
                        title = item.title,
                        subtitle = item.subtitle.ifEmpty { item.year },
                        cover = item.cover,
                        rating = item.rate,
                        badge = if (item.isNew) "新上线" else "",
                        width = -1
                    ) { nav.push(SearchScreen(nav, item.title)) },
                    LinearLayout.LayoutParams(0, -2, 1f).apply {
                        rightMargin = Theme.px(ctx, 12f)
                        bottomMargin = Theme.px(ctx, 12f)
                    }
                )
            }
            repeat(columns - chunk.size) {
                row.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
            }
            gridBox.addView(row, LinearLayout.LayoutParams(-1, -2))
        }
    }

    override fun onHidden() {}
}

// 频道配置：类型列表、标签、地区与年份选项（与 Web 端 home_feed.js 的常量保持一致）
class ChannelConfig(
    val label: String,
    val tags: String,
    val genres: List<String>
) {
    companion object {
        val countries = listOf("中国大陆", "美国", "中国香港", "中国台湾", "日本", "韩国", "英国", "法国", "德国", "泰国", "印度", "西班牙")

        val years: List<Pair<String, String>> = run {
            val current = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
            val list = ArrayList<Pair<String, String>>()
            for (y in current downTo current - 3) list.add("$y,$y" to "$y")
            list.add("2020,2029" to "2020年代")
            list.add("2010,2019" to "2010年代")
            list.add("2000,2009" to "2000年代")
            list.add("1990,1999" to "90年代")
            list.add("1900,1989" to "更早")
            list
        }

        val sorts = listOf(
            "U" to "近期热门",
            "T" to "标记最多",
            "S" to "评分最高",
            "R" to "最新上映"
        )

        fun of(key: String): ChannelConfig = when (key) {
            "movie" -> ChannelConfig(
                "电影", "电影",
                listOf("剧情", "喜剧", "动作", "爱情", "科幻", "动画", "悬疑", "惊悚", "恐怖", "犯罪", "奇幻", "冒险", "战争", "历史", "武侠", "家庭", "传记", "灾难")
            )
            "anime" -> ChannelConfig(
                "动漫", "动画",
                listOf("剧情", "喜剧", "冒险", "奇幻", "科幻", "动作", "爱情", "悬疑", "运动", "音乐", "儿童", "家庭")
            )
            "variety" -> ChannelConfig("综艺", "综艺", listOf("真人秀", "脱口秀", "音乐", "歌舞"))
            "documentary" -> ChannelConfig("纪录片", "纪录片", listOf("历史", "传记", "运动", "音乐", "战争", "犯罪"))
            else -> ChannelConfig(
                "电视剧", "电视剧",
                listOf("剧情", "爱情", "喜剧", "悬疑", "犯罪", "古装", "武侠", "家庭", "奇幻", "科幻", "惊悚", "历史", "战争", "动作", "传记")
            )
        }
    }
}
