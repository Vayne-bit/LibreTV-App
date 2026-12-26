package app.jikan.tv.ui

import android.app.AlertDialog
import android.content.Context
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import app.jikan.tv.data.Sources
import app.jikan.tv.data.VodApi
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.VodItem
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch

// 搜索：屏幕键盘（a-z / 0-9）+ 拼音首字母建议 + 聚合结果。
// 遥控器输中文太麻烦，默认给字母键盘，另留「中文」按钮调系统输入法。
class SearchScreen(private val nav: Navigator, private val initialQuery: String = "") : Screen {
    override val key = "search"
    override val view: View
    private val ctx get() = nav.host
    private val scope = MainScope()

    private val inputView: TextView
    private val suggestRow: LinearLayout
    private val resultsBox: LinearLayout

    private var query = ""
    private var loading = false
    private var pendingInitial = initialQuery

    private val keyboardRows = listOf(
        listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "0"),
        listOf("q", "w", "e", "r", "t", "y", "u", "i", "o", "p"),
        listOf("a", "s", "d", "f", "g", "h", "j", "k", "l"),
        listOf("z", "x", "c", "v", "b", "n", "m")
    )

    init {
        val scroll = ScrollView(ctx).apply {
            setBackgroundColor(Theme.BG)
            isVerticalScrollBarEnabled = false
        }
        val column = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, Theme.px(ctx, 16f), 0, Theme.px(ctx, 44f))
        }
        scroll.addView(column, FrameLayout.LayoutParams(-1, -2))

        column.addView(
            Widgets.text(ctx, "搜索", 30f, Theme.TEXT, bold = true).apply {
                typeface = Theme.display()
                setPadding(Theme.px(ctx, 56f), 0, Theme.px(ctx, 56f), 0)
            }
        )

        val barRow = Widgets.row(ctx).apply {
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 14f), Theme.px(ctx, 56f), 0)
        }
        inputView = Widgets.text(ctx, "", 17f, Theme.TEXT).apply {
            background = Theme.pillSelector(ctx, false)
            setPadding(Theme.px(ctx, 18f), Theme.px(ctx, 11f), Theme.px(ctx, 18f), Theme.px(ctx, 11f))
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener { openSystemInput() }
            setOnFocusChangeListener { v, hasFocus ->
                (v as TextView).setTextColor(if (hasFocus) Theme.BG else Theme.TEXT)
            }
        }
        barRow.addView(inputView, LinearLayout.LayoutParams(0, -2, 1f))
        barRow.addView(
            Widgets.chip(ctx, "中文", false) { openSystemInput() },
            LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 10f) }
        )
        barRow.addView(
            Widgets.chip(ctx, "清空", false) {
                query = ""
                refreshInput()
            },
            LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 8f) }
        )
        barRow.addView(
            Widgets.pill(ctx, "搜索", primary = true) { runSearch(query) },
            LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 10f) }
        )
        column.addView(barRow, LinearLayout.LayoutParams(-1, -2))

        suggestRow = Widgets.row(ctx).apply {
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 10f), 0, 0)
            visibility = View.GONE
        }
        column.addView(
            HorizontalScrollView(ctx).apply {
                isHorizontalScrollBarEnabled = false
                addView(suggestRow)
            },
            LinearLayout.LayoutParams(-1, -2)
        )

        val keyboard = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 12f), Theme.px(ctx, 56f), 0)
        }
        keyboardRows.forEach { keys ->
            val row = Widgets.row(ctx)
            keys.forEach { key ->
                row.addView(
                    Widgets.chip(ctx, key, false) {
                        query += key
                        refreshInput()
                    },
                    LinearLayout.LayoutParams(Theme.px(ctx, 52f), -2).apply { rightMargin = Theme.px(ctx, 7f) }
                )
            }
            keyboard.addView(row, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = Theme.px(ctx, 7f) })
        }
        val extraRow = Widgets.row(ctx)
        extraRow.addView(
            Widgets.chip(ctx, "删除", false) {
                if (query.isNotEmpty()) query = query.dropLast(1)
                refreshInput()
            },
            LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 7f) }
        )
        extraRow.addView(
            Widgets.chip(ctx, "空格", false) {
                query += " "
                refreshInput()
            },
            LinearLayout.LayoutParams(-2, -2)
        )
        keyboard.addView(extraRow)
        column.addView(keyboard, LinearLayout.LayoutParams(-1, -2))

        resultsBox = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 56f), Theme.px(ctx, 20f), Theme.px(ctx, 56f), 0)
        }
        column.addView(resultsBox, LinearLayout.LayoutParams(-1, -2))

        view = scroll
        refreshInput()
    }

    override fun onShown() {
        if (pendingInitial.isNotEmpty()) {
            val value = pendingInitial
            pendingInitial = ""
            runSearch(value)
        }
    }

    private fun refreshInput() {
        val empty = query.isEmpty()
        inputView.text = if (empty) "输入片名，支持拼音首字母（如 lbxx）" else query
        inputView.setTextColor(if (empty) Theme.TEXT_FAINT else Theme.TEXT)
        renderSuggestions()
    }

    private fun renderSuggestions() {
        suggestRow.removeAllViews()
        if (query.isBlank()) {
            suggestRow.visibility = View.GONE
            return
        }
        val values = Suggest.query(query, 8)
        if (values.isEmpty()) {
            suggestRow.visibility = View.GONE
            return
        }
        suggestRow.visibility = View.VISIBLE
        suggestRow.addView(
            Widgets.text(ctx, "猜你想看", 13f, Theme.TEXT_FAINT).apply {
                setPadding(0, 0, Theme.px(ctx, 12f), 0)
                gravity = Gravity.CENTER_VERTICAL
            }
        )
        values.forEach { title ->
            suggestRow.addView(
                Widgets.chip(ctx, title, false) { runSearch(title) },
                LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 8f) }
            )
        }
    }

    private fun runSearch(value: String) {
        val keyword = value.trim()
        if (keyword.isEmpty()) {
            nav.toast("请先输入片名")
            return
        }
        query = keyword
        refreshInput()
        if (loading) return
        loading = true
        resultsBox.removeAllViews()
        resultsBox.addView(Widgets.text(ctx, "正在搜索「$keyword」…", 15f, Theme.TEXT_MUTED))
        scope.launch {
            val items = VodRepository.search(keyword, Sources.enabled())
            loading = false
            renderResults(items)
        }
    }

    private fun renderResults(items: List<VodItem>) {
        resultsBox.removeAllViews()
        if (items.isEmpty()) {
            resultsBox.addView(
                Widgets.text(ctx, "没有找到相关结果", 18f, Theme.TEXT, bold = true).apply {
                    setPadding(0, Theme.px(ctx, 20f), 0, Theme.px(ctx, 6f))
                }
            )
            resultsBox.addView(
                Widgets.text(
                    ctx,
                    "换个关键词，或在「设置 → 数据源」里多勾选几个源。当前启用 ${Sources.enabled().size} 个源。",
                    13f, Theme.TEXT_FAINT, maxLines = 3
                )
            )
            return
        }
        val groups = LinkedHashMap<String, MutableList<VodItem>>()
        items.forEach { item ->
            val groupKey = VodApi.normalizeTitle(item.name)
            groups.getOrPut(groupKey) { ArrayList() }.add(item)
        }
        resultsBox.addView(
            Widgets.text(ctx, "共 ${groups.size} 部 · ${items.size} 条结果", 13f, Theme.TEXT_FAINT)
        )
        val columns = 6
        groups.values.toList().chunked(columns).forEach { chunk ->
            val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
            chunk.forEach { group ->
                val first = group.first()
                row.addView(
                    Widgets.posterCard(
                        ctx = ctx,
                        title = first.name,
                        subtitle = listOf(first.type, first.year).filter { it.isNotEmpty() }.joinToString(" · "),
                        cover = first.pic,
                        rating = "",
                        badge = if (group.size > 1) "${group.size} 个源" else first.remarks,
                        width = -1
                    ) { nav.push(DetailScreen(nav, first.name, group)) },
                    LinearLayout.LayoutParams(0, -2, 1f).apply {
                        rightMargin = Theme.px(ctx, 12f)
                        bottomMargin = Theme.px(ctx, 14f)
                    }
                )
            }
            repeat(columns - chunk.size) {
                row.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
            }
            resultsBox.addView(row, LinearLayout.LayoutParams(-1, -2))
        }
    }

    // 中文输入：借系统输入法，弹一个小对话框，避免在电视上堆九宫格拼音
    private fun openSystemInput() {
        val edit = EditText(ctx).apply {
            setText(query)
            setSelection(text.length)
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            hint = "输入片名后点「搜索」"
            setTextColor(Theme.TEXT)
            setHintTextColor(Theme.TEXT_FAINT)
            showSoftInputOnFocus = true
            setSingleLine()
        }
        val dialog = AlertDialog.Builder(ctx)
            .setTitle("中文输入")
            .setView(edit)
            .setPositiveButton("搜索") { _, _ -> runSearch(edit.text.toString()) }
            .setNegativeButton("取消", null)
            .create()
        dialog.setOnShowListener {
            edit.requestFocus()
            edit.post {
                val imm = ctx.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                imm?.showSoftInput(edit, InputMethodManager.SHOW_IMPLICIT)
            }
        }
        dialog.show()
    }

    override fun onHidden() {}
}
