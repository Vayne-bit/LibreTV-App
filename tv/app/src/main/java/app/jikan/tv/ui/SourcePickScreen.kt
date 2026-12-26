package app.jikan.tv.ui

import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.VodDetail
import app.jikan.tv.playback.SwitchIntel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 换源页：列出其它源的同名条目，按健康分排序，冷却中的排后面并标注。
// 选中后回到上层并直接开播（保持当前集号）。
class SourcePickScreen(
    private val nav: Navigator,
    private val current: VodDetail,
    private val lineIndex: Int,
    private val episodeIndex: Int
) : Screen {
    override val key = "source-pick:${current.name}"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()
    private val box = LinearLayout(nav.host).apply { orientation = LinearLayout.VERTICAL }

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        scroll.addView(box, FrameLayout.LayoutParams(-1, -2))
        box.setPadding(
            Theme.px(ctx, 56f), Theme.px(ctx, 26f),
            Theme.px(ctx, 56f), Theme.px(ctx, 40f)
        )
        box.addView(Widgets.text(ctx, "给《${current.name}》换源", 28f, Theme.TEXT, bold = true).apply {
            typeface = Theme.display()
        })
        box.addView(
            Widgets.text(
                ctx,
                "当前：${current.sourceName} · ${current.lines.getOrNull(lineIndex)?.name ?: ""} · 第${episodeIndex + 1}集",
                13f, Theme.TEXT_FAINT
            ).apply { setPadding(0, Theme.px(ctx, 8f), 0, Theme.px(ctx, 18f)) }
        )
        val loading = Widgets.text(ctx, "正在搜索其它源…", 15f, Theme.TEXT_MUTED)
        box.addView(loading)
        view = scroll
        load(loading)
    }

    private fun load(loading: View) {
        val work = SwitchIntel.workId(current.name, episodeIndex)
        scope.launch {
            val alts = withContext(Dispatchers.IO) {
                VodRepository.alternatives(current.name, current.sourceKey, work, episodeIndex)
            }
            box.removeView(loading)
            if (alts.isEmpty()) {
                box.addView(Widgets.text(ctx, "没有找到其它可用源", 15f, Theme.TEXT_MUTED))
                return@launch
            }
            alts.forEach { alt ->
                val verdict = SwitchIntel.healthOf(alt.sourceKey, work)
                val badge = when {
                    verdict.cooled -> "冷却中"
                    verdict.rank >= 0.7 -> "较稳"
                    else -> ""
                }
                val card = Widgets.row(ctx).apply {
                    background = Theme.cardSelector(ctx, 12f)
                    setPadding(
                        Theme.px(ctx, 20f), Theme.px(ctx, 14f),
                        Theme.px(ctx, 20f), Theme.px(ctx, 14f)
                    )
                    isFocusable = true
                    isFocusableInTouchMode = true
                    setOnClickListener {
                        val line = VodRepository.preferredLine(alt.lines)
                        nav.pop()
                        nav.play(alt, line, episodeIndex)
                    }
                    Theme.attachFocusScale(this, 1.02f)
                }
                val textBox = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
                textBox.addView(Widgets.text(ctx, alt.sourceName, 16f, Theme.TEXT, bold = true))
                textBox.addView(
                    Widgets.text(
                        ctx,
                        "${alt.episodeCount()} 集 · ${alt.lines.size} 条线路" + if (badge.isNotEmpty()) " · $badge" else "",
                        12f,
                        if (badge == "冷却中") Theme.RATING else Theme.TEXT_FAINT
                    ).apply { setPadding(0, Theme.px(ctx, 4f), 0, 0) }
                )
                card.addView(textBox, LinearLayout.LayoutParams(0, -2, 1f))
                card.addView(Widgets.text(ctx, "切换", 14f, Theme.accent, bold = true))
                box.addView(card, LinearLayout.LayoutParams(-1, -2).apply {
                    bottomMargin = Theme.px(ctx, 10f)
                })
            }
        }
    }

    override fun onHidden() {}
}
