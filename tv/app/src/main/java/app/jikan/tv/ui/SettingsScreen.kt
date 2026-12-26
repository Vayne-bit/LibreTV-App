package app.jikan.tv.ui

import android.app.AlertDialog
import android.text.InputType
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import app.jikan.tv.BuildConfig
import app.jikan.tv.data.Sources
import app.jikan.tv.model.Source
import app.jikan.tv.storage.Store

// 设置：数据源 / 外观 / 播放 / 存储 / 关于。
// 主题色与字号改完直接重建界面；渲染方式与缓冲深度要重开视频才生效。
class SettingsScreen(private val nav: Navigator) : Screen {
    override val key = "settings"
    override val view: View
    private val ctx get() = nav.host
    private val column = LinearLayout(nav.host).apply { orientation = LinearLayout.VERTICAL }

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))
        column.setPadding(
            Theme.px(ctx, 56f), Theme.px(ctx, 22f),
            Theme.px(ctx, 56f), Theme.px(ctx, 48f)
        )
        view = scroll
        render()
    }

    private fun render() {
        column.removeAllViews()
        column.addView(
            Widgets.text(ctx, "设置", 30f, Theme.TEXT, bold = true).apply { typeface = Theme.display() }
        )
        column.addView(feedbackCard())
        column.addView(appearanceCard())
        column.addView(playbackCard())
        column.addView(sourcesCard())
        column.addView(storageCard())
        column.addView(aboutCard())
    }

    private fun card(title: String): LinearLayout {
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = Theme.cardSelector(ctx, 12f)
            setPadding(
                Theme.px(ctx, 24f), Theme.px(ctx, 16f),
                Theme.px(ctx, 24f), Theme.px(ctx, 18f)
            )
        }
        box.addView(Widgets.text(ctx, title, 17f, Theme.TEXT, bold = true))
        box.layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = Theme.px(ctx, 16f) }
        return box
    }

    private fun feedbackCard(): LinearLayout {
        val box = card("遇到问题？")
        box.addView(
            Widgets.text(
                ctx,
                "电视上不方便打字：打开诊断信息，把这一屏拍下来发给开发者即可（设备、版本、上次播放和最近错误都在里面）。",
                13f, Theme.TEXT_MUTED, maxLines = 2
            ).apply { setPadding(0, Theme.px(ctx, 6f), 0, 0) }
        )
        box.addView(
            Widgets.pill(ctx, "打开诊断信息（拍照反馈）", primary = true) { nav.push(DiagScreen(nav)) },
            LinearLayout.LayoutParams(-2, -2).apply { topMargin = Theme.px(ctx, 12f) }
        )
        return box
    }

    private fun row(parent: LinearLayout, label: String, desc: String, control: View) {
        val line = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 12f), 0, 0) }
        val textBox = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        textBox.addView(Widgets.text(ctx, label, 15f, Theme.TEXT))
        if (desc.isNotEmpty()) {
            textBox.addView(
                Widgets.text(ctx, desc, 12f, Theme.TEXT_FAINT, maxLines = 2).apply {
                    setPadding(0, Theme.px(ctx, 3f), 0, 0)
                }
            )
        }
        line.addView(textBox, LinearLayout.LayoutParams(0, -2, 1f))
        line.addView(control, LinearLayout.LayoutParams(-2, -2))
        parent.addView(line, LinearLayout.LayoutParams(-1, -2))
    }

    private fun chips(options: List<Pair<String, String>>, selected: String, onPick: (String) -> Unit): View {
        val box = Widgets.row(ctx)
        options.forEach { (value, label) ->
            box.addView(
                Widgets.chip(ctx, label, value == selected) { onPick(value) },
                LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 8f) }
            )
        }
        return box
    }

    private fun appearanceCard(): LinearLayout {
        val box = card("外观")
        val accents = listOf(
            "rose" to "玫瑰粉",
            "bamboo" to "竹青绿",
            "sky" to "天青蓝",
            "amber" to "琥珀橙",
            "violet" to "紫罗兰",
            "crimson" to "绯红"
        )
        row(box, "主题色", "按钮和选中态使用的颜色", chips(accents, Store.accent) { value ->
            Store.accent = value
            recreate()
        })
        row(
            box, "字号", "电视离得远，看不清可以调大",
            chips(listOf("0" to "标准", "1" to "大号", "2" to "特大号"), Store.fontSize.toString()) { value ->
                Store.fontSize = value.toIntOrNull() ?: 0
                recreate()
            }
        )
        return box
    }

    private fun playbackCard(): LinearLayout {
        val box = card("播放")
        row(
            box, "画面渲染方式", "换台后画面比例异常时改用 TextureView",
            chips(listOf("0" to "SurfaceView", "1" to "TextureView"), Store.surfaceMode.toString()) { value ->
                Store.surfaceMode = value.toIntOrNull() ?: 0
                nav.toast("已切换渲染方式，重开视频后生效")
            }
        )
        row(
            box, "缓冲深度", "网络差选深缓冲，起播慢但更抗卡顿",
            chips(listOf("0" to "自动", "1" to "浅", "2" to "深"), Store.bufferDepth.toString()) { value ->
                Store.bufferDepth = value.toIntOrNull() ?: 0
                nav.toast("已切换缓冲深度，重开视频后生效")
            }
        )
        row(
            box, "画面比例", "4:3 或宽银幕片源被拉变形时切换",
            chips(listOf("0" to "适应", "1" to "铺满", "2" to "拉伸"), Store.aspectMode.toString()) { value ->
                Store.aspectMode = value.toIntOrNull() ?: 0
                nav.toast("已切换画面比例，重开视频后生效")
            }
        )
        return box
    }

    private fun sourcesCard(): LinearLayout {
        val box = card("数据源")
        val enabled = Store.enabledSourceKeys
        box.addView(
            Widgets.text(ctx, "已启用 " + enabled.size + " / " + Sources.all().size + " 个源", 13f, Theme.TEXT_FAINT).apply {
                setPadding(0, Theme.px(ctx, 8f), 0, Theme.px(ctx, 6f))
            }
        )

        val actions = Widgets.row(ctx).apply { setPadding(0, 0, 0, Theme.px(ctx, 10f)) }
        actions.addView(Widgets.chip(ctx, "全选", false) {
            Store.enabledSourceKeys = Sources.all().map { it.key }.toSet()
            render()
        })
        actions.addView(
            Widgets.chip(ctx, "只留内置", false) {
                Store.enabledSourceKeys = Sources.builtIn.map { it.key }.toSet()
                render()
            },
            LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 8f) }
        )
        actions.addView(
            Widgets.chip(ctx, "添加自定义源", false) { addCustomSource() },
            LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 8f) }
        )
        box.addView(actions)

        Sources.all().chunked(3).forEach { chunk ->
            val line = Widgets.row(ctx)
            chunk.forEach { source ->
                val active = source.key in enabled
                line.addView(
                    Widgets.chip(ctx, source.name, active) {
                        val next = Store.enabledSourceKeys.toMutableSet()
                        if (active) next.remove(source.key) else next.add(source.key)
                        if (next.isEmpty()) {
                            nav.toast("至少要保留一个数据源")
                        } else {
                            Store.enabledSourceKeys = next
                            render()
                        }
                    },
                    LinearLayout.LayoutParams(0, -2, 1f).apply {
                        rightMargin = Theme.px(ctx, 8f)
                        bottomMargin = Theme.px(ctx, 8f)
                    }
                )
            }
            repeat(3 - chunk.size) {
                line.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
            }
            box.addView(line, LinearLayout.LayoutParams(-1, -2))
        }
        return box
    }

    private fun addCustomSource() {
        val form = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 20f), Theme.px(ctx, 8f), Theme.px(ctx, 20f), 0)
        }
        val nameInput = EditText(ctx).apply {
            hint = "名称（如：我的源）"
            inputType = InputType.TYPE_CLASS_TEXT
            setSingleLine()
        }
        val urlInput = EditText(ctx).apply {
            hint = "只填域名，例如 https://abc.com"
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine()
        }
        form.addView(nameInput)
        form.addView(urlInput)
        form.addView(
            Widgets.text(
                ctx,
                "只填域名，不要带 /api.php/provide/vod/ 路径；加之前在电脑浏览器确认「域名 + /api.php/provide/vod/?ac=videolist&wd=测试」能返回带 list 的 JSON。",
                12f, Theme.TEXT_FAINT, maxLines = 4
            ).apply { setPadding(0, Theme.px(ctx, 8f), 0, 0) }
        )
        AlertDialog.Builder(ctx)
            .setTitle("添加自定义源")
            .setView(form)
            .setPositiveButton("添加") { _, _ ->
                val url = urlInput.text.toString().trim().trimEnd('/')
                if (!url.startsWith("http")) {
                    nav.toast("地址要以 http(s):// 开头")
                    return@setPositiveButton
                }
                val name = nameInput.text.toString().trim().ifEmpty { url }
                val list = Store.customSources.toMutableList()
                list.add(Source(key = "custom_" + System.currentTimeMillis(), name = name, api = url))
                Store.customSources = list
                Store.enabledSourceKeys = Store.enabledSourceKeys + list.last().key
                render()
                nav.toast("已添加「" + name + "」")
            }
            .setNegativeButton("取消", null)
            .show()
    }

    private fun storageCard(): LinearLayout {
        val box = card("存储")
        row(
            box,
            "清除本地数据",
            "会清空观看历史、收藏、播放偏好；数据源勾选保留",
            Widgets.chip(ctx, "清除", false) {
                AlertDialog.Builder(ctx)
                    .setTitle("确认清除本地数据？")
                    .setMessage("观看历史、收藏、主题与播放偏好都会被清空，无法恢复。")
                    .setPositiveButton("清除") { _, _ ->
                        Store.clearLocalData()
                        nav.toast("已清除本地数据")
                        recreate()
                    }
                    .setNegativeButton("取消", null)
                    .show()
            }
        )
        return box
    }

    private fun aboutCard(): LinearLayout {
        val box = card("关于")
        box.addView(
            Widgets.text(ctx, "即看TV  " + BuildConfig.VERSION_NAME, 15f, Theme.TEXT).apply {
                setPadding(0, Theme.px(ctx, 8f), 0, 0)
            }
        )
        box.addView(
            Widgets.text(
                ctx,
                "免费影视聚合搜索与播放工具。不存储、不上传、不分发任何视频内容，所有内容来自第三方公开接口，广告与本应用无关。",
                12f, Theme.TEXT_FAINT, maxLines = 4
            ).apply { setPadding(0, Theme.px(ctx, 6f), 0, 0) }
        )
        return box
    }

    private fun recreate() {
        nav.switchRoot("settings", SettingsScreen(nav))
    }

    override fun onHidden() {}
}
