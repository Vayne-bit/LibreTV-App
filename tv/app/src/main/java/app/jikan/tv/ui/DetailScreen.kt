package app.jikan.tv.ui

import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.data.DoubanApi
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.DoubanDetail
import app.jikan.tv.model.FavoriteEntry
import app.jikan.tv.model.VodDetail
import app.jikan.tv.model.VodItem
import app.jikan.tv.storage.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 详情页：剧照背景 + 海报 + 豆瓣评分/简介/导演主演 + 线路 + 选集网格 + 收藏。
// 采集站条目没有豆瓣 ID，评分等信息按片名匹配，拿不到就只显示采集站字段。
class DetailScreen(
    private val nav: Navigator,
    private val title: String,
    private val items: List<VodItem>
) : Screen {
    override val key = "detail:$title"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()

    private val content = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
    private var detail: VodDetail? = null
    private var douban: DoubanDetail? = null
    private var lineIndex = 0
    private var episodeIndex = 0

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        scroll.addView(content, FrameLayout.LayoutParams(-1, -2))
        view = scroll
        renderLoading()
        load()
    }

    private fun load() {
        scope.launch {
            val resolved = withContext(Dispatchers.IO) {
                items.firstNotNullOfOrNull { item -> VodRepository.detail(item) }
            }
            if (resolved == null) {
                renderError()
                return@launch
            }
            detail = resolved
            lineIndex = VodRepository.preferredLine(resolved.lines)
            episodeIndex = Store.history.firstOrNull { it.title == resolved.name }?.episodeIndex ?: 0
            render()
            focusPrimary()
            val hit = withContext(Dispatchers.IO) {
                val id = DoubanApi.findSubject(resolved.name, resolved.year) ?: return@withContext null
                DoubanApi.detail(id, if (resolved.episodeCount() > 1) "tv" else "movie", resolved.episodeCount())
            }
            if (hit != null) {
                douban = hit
                val focus = content.findFocus()
                render()
                focus?.requestFocus()
                if (focus == null) focusPrimary()
            }
        }
    }

    private fun focusPrimary() {
        view.post { content.findViewWithTag<View>("detail-play")?.requestFocus() }
    }

    private fun renderLoading() {
        content.removeAllViews()
        content.addView(
            Widgets.text(ctx, "正在获取《$title》…", 18f, Theme.TEXT_MUTED).apply {
                setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 60f), 0, 0)
            }
        )
    }

    private fun renderError() {
        content.removeAllViews()
        content.addView(
            Widgets.text(ctx, "没有拿到《$title》的详情", 24f, Theme.TEXT, bold = true).apply {
                setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 56f), 0, 0)
            }
        )
        content.addView(
            Widgets.text(ctx, "所有源都可能失效了，返回上一页换个关键词再搜", 14f, Theme.TEXT_MUTED).apply {
                setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 10f), 0, 0)
            }
        )
    }

    private fun render() {
        val data = detail ?: return
        content.removeAllViews()
        content.addView(header(data))
        content.addView(infoBlock(data))
        if (data.lines.size > 1) content.addView(lineChips(data))
        content.addView(episodeBlock(data))
    }

    private fun header(data: VodDetail): View {
        val hero = FrameLayout(ctx)
        val backdrop = ImageView(ctx).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
        hero.addView(backdrop, FrameLayout.LayoutParams(-1, -1))
        ImageLoader.load(douban?.cover?.ifEmpty { null } ?: data.pic, backdrop)
        hero.addView(Widgets.scrim(ctx), FrameLayout.LayoutParams(-1, -1))
        hero.addView(
            View(ctx).apply {
                background = android.graphics.drawable.GradientDrawable(
                    android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                    intArrayOf(Color.TRANSPARENT, Theme.BG)
                )
            },
            FrameLayout.LayoutParams(-1, -1)
        )
        val body = Widgets.row(ctx).apply {
            gravity = Gravity.BOTTOM
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 40f), Theme.px(ctx, 56f), Theme.px(ctx, 22f))
        }
        val poster = PosterImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Theme.SURFACE_2)
        }
        ImageLoader.load(data.pic, poster)
        body.addView(
            poster,
            LinearLayout.LayoutParams(Theme.px(ctx, 168f), Theme.px(ctx, 252f)).apply {
                rightMargin = Theme.px(ctx, 26f)
            }
        )
        body.addView(metaColumn(data), LinearLayout.LayoutParams(0, -2, 1f))
        hero.addView(body, FrameLayout.LayoutParams(-1, -1))
        return hero
    }

    private fun metaColumn(data: VodDetail): View {
        val column = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        column.addView(
            Widgets.text(ctx, data.name, 40f, Color.parseColor("#f4f1ea"), bold = true).apply {
                typeface = Theme.display()
                maxLines = 2
            }
        )
        val d = douban
        val tags = (if (d != null) listOf(d.year) + d.countries + d.genres else listOf(data.type, data.year, data.area))
            .filter { it.isNotEmpty() }
        if (tags.isNotEmpty()) {
            column.addView(
                Widgets.text(ctx, tags.joinToString(" · "), 14f, Color.parseColor("#C4FFFFFF")).apply {
                    setPadding(0, Theme.px(ctx, 8f), 0, 0)
                }
            )
        }
        if (d != null && d.rate > 0) {
            column.addView(
                Widgets.text(ctx, "${d.rate} 豆瓣评分", 15f, Theme.RATING, bold = true).apply {
                    setPadding(0, Theme.px(ctx, 8f), 0, 0)
                }
            )
        }
        val directors = d?.directors?.takeIf { it.isNotEmpty() }?.joinToString(" / ") ?: data.director
        val actors = d?.actors?.takeIf { it.isNotEmpty() }?.joinToString(" / ") ?: data.actors
        listOf("导演" to directors, "主演" to actors, "状态" to data.remarks)
            .filter { it.second.isNotBlank() }
            .forEach { (label, value) -> column.addView(metaRow(label, value)) }

        val actions = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 18f), 0, 0) }
        val favorite = Store.isFavorite(data.name)
        val playLabel = if (episodeIndex > 0) "继续看第 ${episodeIndex + 1} 集" else "立即播放"
        actions.addView(
            Widgets.pill(ctx, playLabel, primary = true) {
                nav.play(data, lineIndex, episodeIndex)
            }.apply { tag = "detail-play" }
        )
        actions.addView(View(ctx), LinearLayout.LayoutParams(Theme.px(ctx, 12f), 1))
        actions.addView(Widgets.pill(ctx, if (favorite) "已收藏" else "收藏", primary = false) {
            Store.toggleFavorite(
                FavoriteEntry(
                    title = data.name,
                    sourceKey = data.sourceKey,
                    sourceName = data.sourceName,
                    vodId = data.id,
                    cover = data.pic,
                    year = data.year,
                    updatedAt = System.currentTimeMillis()
                )
            )
            val focus = content.findFocus()
            render()
            focus?.requestFocus() ?: focusPrimary()
        })
        actions.addView(View(ctx), LinearLayout.LayoutParams(Theme.px(ctx, 12f), 1))
        actions.addView(Widgets.pill(ctx, "换源", primary = false) {
            nav.push(SourcePickScreen(nav, data, lineIndex, episodeIndex))
        })
        column.addView(actions)
        return column
    }

    private fun metaRow(label: String, value: String): View {
        val row = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 6f), 0, 0) }
        row.addView(
            Widgets.text(ctx, label, 13f, Color.parseColor("#8CFFFFFF")),
            LinearLayout.LayoutParams(Theme.px(ctx, 46f), -2)
        )
        row.addView(
            Widgets.text(ctx, value, 13f, Color.parseColor("#E0FFFFFF"), maxLines = 2),
            LinearLayout.LayoutParams(0, -2, 1f)
        )
        return row
    }

    private fun infoBlock(data: VodDetail): View {
        val intro = douban?.intro?.ifEmpty { null } ?: data.intro
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = Theme.cardSelector(ctx, 12f)
            setPadding(Theme.px(ctx, 24f), Theme.px(ctx, 18f), Theme.px(ctx, 24f), Theme.px(ctx, 18f))
        }
        box.addView(Widgets.text(ctx, "简介", 17f, Theme.TEXT, bold = true))
        box.addView(
            Widgets.text(ctx, intro.ifBlank { "暂无简介" }, 14f, Theme.TEXT_MUTED, maxLines = 6).apply {
                setPadding(0, Theme.px(ctx, 8f), 0, 0)
            }
        )
        box.layoutParams = LinearLayout.LayoutParams(-1, -2).apply {
            leftMargin = Theme.px(ctx, 56f)
            rightMargin = Theme.px(ctx, 56f)
            topMargin = Theme.px(ctx, 16f)
        }
        return box
    }

    private fun lineChips(data: VodDetail): View {
        val row = Widgets.row(ctx).apply {
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 20f), 0, 0)
        }
        row.addView(
            Widgets.text(ctx, "线路", 14f, Theme.TEXT_FAINT).apply {
                setPadding(0, 0, Theme.px(ctx, 14f), 0)
            }
        )
        data.lines.forEachIndexed { index, line ->
            row.addView(
                Widgets.chip(ctx, "${line.name} (${line.episodes.size})", index == lineIndex) {
                    lineIndex = index
                    episodeIndex = episodeIndex.coerceIn(0, (line.episodes.size - 1).coerceAtLeast(0))
                    render()
                },
                LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 8f) }
            )
        }
        return row
    }

    private fun episodeBlock(data: VodDetail): View {
        val line = data.lines.getOrNull(lineIndex) ?: return View(ctx)
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 22f), Theme.px(ctx, 56f), Theme.px(ctx, 40f))
        }
        box.addView(Widgets.text(ctx, "选集 · ${line.episodes.size} 集", 17f, Theme.TEXT, bold = true))
        val columns = 12
        val indexed = line.episodes.withIndex().toList()
        indexed.chunked(columns).forEach { chunk ->
            val row = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 10f), 0, 0) }
            chunk.forEach { entry ->
                val label = entry.value.name.ifBlank { "第${entry.index + 1}集" }
                row.addView(
                    Widgets.chip(ctx, label, entry.index == episodeIndex) {
                        episodeIndex = entry.index
                        render()
                        nav.play(data, lineIndex, entry.index)
                    },
                    LinearLayout.LayoutParams(Theme.px(ctx, 68f), -2).apply { rightMargin = Theme.px(ctx, 8f) }
                )
            }
            repeat(columns - chunk.size) {
                row.addView(View(ctx), LinearLayout.LayoutParams(Theme.px(ctx, 76f), 1))
            }
            box.addView(row)
        }
        return box
    }

    override fun onShown() {
        view.post { if (content.findFocus() == null) focusPrimary() }
    }

    override fun onHidden() {}
}
