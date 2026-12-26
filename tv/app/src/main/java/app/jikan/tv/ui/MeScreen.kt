package app.jikan.tv.ui

import android.view.View
import android.widget.ImageView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.FavoriteEntry
import app.jikan.tv.model.HistoryEntry
import app.jikan.tv.model.VodItem
import app.jikan.tv.storage.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 我的：观看历史 / 收藏 两个 tab。历史点了直接续播（先拉详情拿线路再进播放页）。
class MeScreen(private val nav: Navigator) : Screen {
    override val key = "me:history"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()

    private val body = LinearLayout(nav.host).apply { orientation = LinearLayout.VERTICAL }
    private var tab = "history"

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        val column = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 20f), Theme.px(ctx, 56f), Theme.px(ctx, 44f))
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))
        column.addView(
            Widgets.text(ctx, "我的", 30f, Theme.TEXT, bold = true).apply { typeface = Theme.display() }
        )
        val tabs = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 14f), 0, Theme.px(ctx, 6f)) }
        tabs.addView(
            Widgets.chip(ctx, "观看历史", tab == "history") {
                tab = "history"
                render()
            },
            LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 10f) }
        )
        tabs.addView(
            Widgets.chip(ctx, "收藏", tab == "fav") {
                tab = "fav"
                render()
            }
        )
        column.addView(tabs)
        column.addView(body, LinearLayout.LayoutParams(-1, -2))
        view = scroll
        render()
    }

    private fun render() {
        body.removeAllViews()
        if (tab == "history") renderHistory() else renderFavorites()
    }

    private fun renderHistory() {
        val items = Store.history.sortedByDescending { it.updatedAt }
        if (items.isEmpty()) {
            body.addView(
                Widgets.text(ctx, "还没有观看记录", 16f, Theme.TEXT_MUTED).apply {
                    setPadding(0, Theme.px(ctx, 26f), 0, 0)
                }
            )
            return
        }
        items.take(30).forEach { entry -> body.addView(historyCard(entry)) }
    }

    private fun historyCard(entry: HistoryEntry): View {
        val card = Widgets.row(ctx).apply {
            background = Theme.cardSelector(ctx, 12f)
            setPadding(Theme.px(ctx, 12f), Theme.px(ctx, 10f), Theme.px(ctx, 16f), Theme.px(ctx, 10f))
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener { resume(entry) }
            Theme.attachFocusScale(this, 1.02f)
        }
        val cover = ImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Theme.SURFACE_2)
        }
        ImageLoader.load(entry.cover, cover)
        card.addView(
            cover,
            LinearLayout.LayoutParams(Theme.px(ctx, 96f), Theme.px(ctx, 144f)).apply {
                rightMargin = Theme.px(ctx, 16f)
            }
        )
        val column = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        column.addView(Widgets.text(ctx, entry.title, 17f, Theme.TEXT, bold = true))
        val percent = if (entry.durationMs > 0) {
            ((entry.positionMs * 100) / entry.durationMs).coerceIn(0, 100)
        } else 0
        val meta = listOf(
            "第 ${entry.episodeIndex + 1} 集",
            if (percent > 0) "已看 $percent%" else "",
            entry.sourceName
        ).filter { it.isNotEmpty() }.joinToString(" · ")
        column.addView(
            Widgets.text(ctx, meta, 13f, Theme.TEXT_FAINT).apply {
                setPadding(0, Theme.px(ctx, 6f), 0, 0)
            }
        )
        card.addView(column, LinearLayout.LayoutParams(0, -2, 1f))
        card.addView(Widgets.text(ctx, "继续看", 14f, Theme.accent, bold = true))
        card.layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = Theme.px(ctx, 10f) }
        return card
    }

    private fun resume(entry: HistoryEntry) {
        val item = VodItem(
            id = entry.vodId,
            name = entry.title,
            pic = entry.cover,
            sourceKey = entry.sourceKey,
            sourceName = entry.sourceName
        )
        nav.toast("正在打开《${entry.title}》…")
        scope.launch {
            val detail = withContext(Dispatchers.IO) { VodRepository.detail(item) }
            if (detail == null || detail.lines.isEmpty()) {
                nav.toast("片源不可用，去搜索换一个源")
                return@launch
            }
            val line = VodRepository.preferredLine(detail.lines)
            val episode = entry.episodeIndex.coerceIn(
                0, (detail.lines[line].episodes.size - 1).coerceAtLeast(0)
            )
            nav.push(PlayerScreen(nav, detail, line, episode, entry.positionMs))
        }
    }

    private fun renderFavorites() {
        val items = Store.favorites.sortedByDescending { it.updatedAt }
        if (items.isEmpty()) {
            body.addView(
                Widgets.text(ctx, "还没有收藏。在详情页点「收藏」即可加入", 16f, Theme.TEXT_MUTED).apply {
                    setPadding(0, Theme.px(ctx, 26f), 0, 0)
                }
            )
            return
        }
        val columns = 6
        items.chunked(columns).forEach { chunk ->
            val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
            chunk.forEach { entry -> row.addView(favoriteCard(entry)) }
            repeat(columns - chunk.size) {
                row.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
            }
            body.addView(row, LinearLayout.LayoutParams(-1, -2))
        }
    }

    private fun favoriteCard(entry: FavoriteEntry): View {
        val card = Widgets.posterCard(
            ctx = ctx,
            title = entry.title,
            subtitle = listOf(entry.year, entry.sourceName).filter { it.isNotEmpty() }.joinToString(" · "),
            cover = entry.cover,
            rating = "",
            badge = "",
            width = -1
        ) {
            nav.push(
                DetailScreen(
                    nav,
                    entry.title,
                    listOf(
                        VodItem(
                            id = entry.vodId,
                            name = entry.title,
                            pic = entry.cover,
                            year = entry.year,
                            sourceKey = entry.sourceKey,
                            sourceName = entry.sourceName
                        )
                    )
                )
            )
        }
        card.layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply {
            rightMargin = Theme.px(ctx, 12f)
            bottomMargin = Theme.px(ctx, 12f)
        }
        return card
    }

    override fun onHidden() {}
}
