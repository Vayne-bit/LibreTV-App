package app.jikan.tv.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.BuildConfig
import app.jikan.tv.data.Sources
import app.jikan.tv.storage.Store

// 一屏可拍照的诊断信息：设备 / 版本 / 当前设置 + 上次播放 + 最近错误。
// 目标是在 1080p 电视上不用滚动一屏看完，手机拍下来就能直接发。
class DiagScreen(private val nav: Navigator) : Screen {
    override val key = "diag"
    override val view: View
    private val ctx get() = nav.host
    private val column = LinearLayout(nav.host).apply { orientation = LinearLayout.VERTICAL }

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))
        column.setPadding(Theme.px(ctx, 44f), Theme.px(ctx, 14f), Theme.px(ctx, 44f), Theme.px(ctx, 12f))
        view = scroll
        render()
    }

    override fun onShown() {
        render()
    }

    private fun render() {
        column.removeAllViews()
        val dm = ctx.resources.displayMetrics

        val head = Widgets.row(ctx)
        head.addView(
            Widgets.text(ctx, "诊断信息", 26f, Theme.TEXT, bold = true).apply { typeface = Theme.display() }
        )
        head.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
        head.addView(Widgets.text(ctx, "把这一屏拍照发给开发者 · 返回键退出", 12f, Theme.TEXT_MUTED))
        column.addView(head)
        column.addView(
            Widgets.text(
                ctx,
                "生成 ${Diag.clock()} · 即看TV ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                12f, Theme.TEXT_FAINT
            ).apply { setPadding(0, Theme.px(ctx, 4f), 0, 0) }
        )

        column.addView(
            kv("设备", "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} · API ${Build.VERSION.SDK_INT}")
        )
        column.addView(
            kv(
                "屏幕",
                "${dm.widthPixels}×${dm.heightPixels} · ${dm.densityDpi}dpi · 缩放 ${"%.2f".format(Theme.scale(ctx))} · ${Build.SUPPORTED_ABIS.joinToString("/")}"
            )
        )
        column.addView(kv("网络", networkLabel()))
        column.addView(kv("外观", "主题 ${accentLabel(Store.accent)} · 字号 ${fontLabel(Store.fontSize)}"))
        column.addView(
            kv(
                "播放设置",
                "渲染 ${if (Store.surfaceMode == 1) "TextureView" else "SurfaceView"} · 缓冲 ${bufferLabel(Store.bufferDepth)} · 画面 ${aspectLabel(Store.aspectMode)}"
            )
        )
        column.addView(kv("数据源", "启用 ${Sources.enabled().size}/${Sources.all().size} · 自定义 ${Store.customSources.size}"))

        column.addView(divider())
        column.addView(Widgets.text(ctx, "上次播放", 15f, Theme.TEXT, bold = true))
        val p = Diag.play
        if (p.title.isBlank()) {
            column.addView(Widgets.text(ctx, "还没有播放记录。先播一集，再回来看这里。", 13f, Theme.TEXT_MUTED))
        } else {
            column.addView(kv("片名", "${p.title} · 第 ${p.episode} 集 / 共 ${p.episodeCount} 集"))
            column.addView(kv("源", "${p.source} · ${p.line}"))
            column.addView(kv("状态", "${p.state} · ${fmtTime(p.positionMs)} / ${fmtTime(p.durationMs)}"))
            column.addView(
                kv(
                    "起播",
                    "${if (p.startupMs >= 0) "${p.startupMs}ms" else "—"} · 卡顿 ${p.stalls} 次 · 自动换源 ${p.budget}"
                )
            )
            column.addView(
                kv("错误", p.lastError.ifBlank { "无" }, if (p.lastError.isNotBlank()) Theme.DANGER else Theme.TEXT)
            )
        }

        column.addView(divider())
        column.addView(Widgets.text(ctx, "最近错误（最多 4 条）", 15f, Theme.TEXT, bold = true))
        val lines = Diag.errorLines()
        if (lines.isEmpty()) {
            column.addView(Widgets.text(ctx, "无", 13f, Theme.TEXT_MUTED))
        } else {
            lines.forEach { column.addView(Widgets.text(ctx, it, 12f, Theme.TEXT_MUTED)) }
        }

        column.addView(divider())
        column.addView(
            Widgets.text(
                ctx,
                "反馈：github.com/Vayne-bit/LibreTV-App/issues · 附上这张照片，再说一句是什么片、点了哪里",
                12f, Theme.TEXT_FAINT
            )
        )
    }

    private fun kv(label: String, value: String, valueColor: Int = Theme.TEXT): View {
        val row = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 3f), 0, 0) }
        row.addView(
            Widgets.text(ctx, label, 12f, Theme.TEXT_FAINT),
            LinearLayout.LayoutParams(Theme.px(ctx, 54f), -2)
        )
        row.addView(
            Widgets.text(ctx, value, 14f, valueColor, maxLines = 2),
            LinearLayout.LayoutParams(0, -2, 1f)
        )
        return row
    }

    private fun divider(): View = View(ctx).apply {
        setBackgroundColor(Theme.BORDER)
        layoutParams = LinearLayout.LayoutParams(-1, Theme.px(ctx, 1f)).apply {
            topMargin = Theme.px(ctx, 8f)
            bottomMargin = Theme.px(ctx, 4f)
        }
    }

    private fun fmtTime(ms: Long): String {
        val total = (ms / 1000).coerceAtLeast(0)
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        return if (h > 0) String.format("%d:%02d:%02d", h, m, s) else String.format("%02d:%02d", m, s)
    }

    private fun networkLabel(): String {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return "?"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return "无网络"
            return when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "以太网"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "蜂窝"
                else -> "已连接"
            }
        }
        return "?"
    }

    private fun accentLabel(key: String): String = when (key) {
        "rose" -> "玫瑰粉"
        "bamboo" -> "竹青绿"
        "sky" -> "天青蓝"
        "amber" -> "琥珀橙"
        "violet" -> "紫罗兰"
        "crimson" -> "绯红"
        else -> key
    }

    private fun fontLabel(i: Int): String = listOf("标准", "大号", "特大号").getOrElse(i) { "标准" }
    private fun bufferLabel(i: Int): String = listOf("自动", "浅", "深").getOrElse(i) { "自动" }
    private fun aspectLabel(i: Int): String = listOf("适应", "铺满", "拉伸").getOrElse(i) { "适应" }

    override fun onHidden() {}
}
