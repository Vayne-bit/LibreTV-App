package app.jikan.tv.ui

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import app.jikan.tv.R
import app.jikan.tv.model.VodDetail
import app.jikan.tv.storage.Store

// 电视端主界面：顶部横向导航 + 页面栈 + 全局焦点记忆。
// 返回键先交给栈顶页面消费，再退栈；首页/频道/我的/设置是根页面，互相替换不叠加。
class MainActivity : Activity(), Navigator {
    override val host: Context get() = this

    private lateinit var contentFrame: FrameLayout
    private lateinit var toastView: TextView
    private lateinit var navPills: LinkedHashMap<String, TextView>
    private lateinit var searchEntry: TextView
    private lateinit var settingsEntry: TextView

    private val stack = ArrayList<Screen>()
    private val focusMemory = HashMap<String, View>()
    private var currentKey = ""

    private val hideToast = Runnable { if (::toastView.isInitialized) toastView.visibility = View.GONE }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        buildUi()
        val requested = Store.lastRoot
        openRoot(if (TOP_ITEMS.containsKey(requested) || requested == "settings") requested else "home:recommend")
    }

    // ---------- 布局 ----------

    private fun buildUi() {
        val rootLayout = FrameLayout(this).apply { setBackgroundColor(Theme.BG) }
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        rootLayout.addView(column, FrameLayout.LayoutParams(-1, -1))
        column.addView(buildNavBar(), LinearLayout.LayoutParams(-1, Theme.px(this, 68f)))
        contentFrame = FrameLayout(this)
        column.addView(contentFrame, LinearLayout.LayoutParams(-1, 0, 1f))

        toastView = TextView(this).apply {
            setTextColor(Theme.TEXT)
            background = Theme.pillSelector(this@MainActivity, false)
            setPadding(
                Theme.px(this@MainActivity, 22f), Theme.px(this@MainActivity, 10f),
                Theme.px(this@MainActivity, 22f), Theme.px(this@MainActivity, 10f)
            )
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Theme.textSize(this@MainActivity, 15f))
            visibility = View.GONE
        }
        rootLayout.addView(
            toastView,
            FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = Theme.px(this@MainActivity, 44f)
            }
        )

        rootLayout.viewTreeObserver.addOnGlobalFocusChangeListener { _, newFocus ->
            val top = stack.lastOrNull() ?: return@addOnGlobalFocusChangeListener
            if (newFocus != null) focusMemory[top.key] = newFocus
        }
        setContentView(rootLayout)
    }

    private fun buildNavBar(): View {
        navPills = LinkedHashMap()
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(Theme.px(this@MainActivity, 30f), 0, Theme.px(this@MainActivity, 22f), 0)
            setBackgroundColor(Theme.BG)
        }

        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener { openRoot("home:recommend") }
        }
        brand.addView(
            ImageView(this).apply {
                setImageResource(R.mipmap.ic_launcher)
                scaleType = ImageView.ScaleType.FIT_CENTER
            },
            LinearLayout.LayoutParams(Theme.px(this, 34f), Theme.px(this, 34f))
        )
        brand.addView(
            Widgets.text(this, "即看TV", 20f, Theme.TEXT, bold = true).apply {
                setPadding(Theme.px(this@MainActivity, 9f), 0, 0, 0)
            }
        )
        bar.addView(brand, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(this@MainActivity, 24f) })

        TOP_ITEMS.forEach { (key, label) ->
            val pill = Widgets.text(this, label, 15f, Theme.TEXT_MUTED).apply {
                gravity = Gravity.CENTER
                setPadding(
                    Theme.px(this@MainActivity, 12f), Theme.px(this@MainActivity, 7f),
                    Theme.px(this@MainActivity, 12f), Theme.px(this@MainActivity, 7f)
                )
                isFocusable = true
                isFocusableInTouchMode = true
                setOnClickListener { openRoot(key) }
                setOnFocusChangeListener { v, hasFocus ->
                    (v as TextView).setTextColor(
                        if (hasFocus) Theme.BG else if (currentKey == key) Theme.accent else Theme.TEXT_MUTED
                    )
                }
            }
            navPills[key] = pill
            bar.addView(pill, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(this@MainActivity, 2f) })
        }

        bar.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))

        searchEntry = navAction("搜索") { push(SearchScreen(this)) }
        settingsEntry = navAction("设置") { openRoot("settings") }
        bar.addView(searchEntry, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(this@MainActivity, 8f) })
        bar.addView(settingsEntry, LinearLayout.LayoutParams(-2, -2))
        return bar
    }

    private fun navAction(label: String, action: () -> Unit): TextView =
        Widgets.text(this, label, 14f, Theme.TEXT_MUTED).apply {
            gravity = Gravity.CENTER
            setPadding(
                Theme.px(this@MainActivity, 14f), Theme.px(this@MainActivity, 8f),
                Theme.px(this@MainActivity, 14f), Theme.px(this@MainActivity, 8f)
            )
            isFocusable = true
            isFocusableInTouchMode = true
            background = Theme.chipSelector(this@MainActivity, false)
            setOnClickListener { action() }
            setOnFocusChangeListener { v, hasFocus ->
                (v as TextView).setTextColor(if (hasFocus) Theme.BG else Theme.TEXT_MUTED)
            }
        }

    // ---------- 页面栈 ----------

    private fun createRootScreen(key: String): Screen = when {
        key == "settings" -> SettingsScreen(this)
        key == "me:history" -> MeScreen(this)
        key.startsWith("home:") -> {
            val sub = key.removePrefix("home:")
            if (sub == "recommend") HomeScreen(this) else ChannelScreen(this, sub)
        }
        else -> HomeScreen(this)
    }

    private fun openRoot(key: String) {
        replaceRoot(key, createRootScreen(key))
    }

    override fun switchRoot(rootKey: String, screen: Screen) {
        replaceRoot(rootKey, screen)
    }

    // 换根页面：旧页面全部退栈并销毁（播放器要 release，否则会继续出声）
    private fun replaceRoot(rootKey: String, screen: Screen) {
        val previous = stack.toList()
        stack.clear()
        previous.forEach { it.onHidden() }
        previous.forEach { it.onDestroyView() }
        stack.add(screen)
        currentKey = rootKey
        Store.lastRoot = rootKey
        highlightTop()
        renderTop()
    }

    override fun push(screen: Screen) {
        stack.lastOrNull()?.onHidden()
        stack.add(screen)
        renderTop()
    }

    override fun pop() {
        if (stack.size <= 1) return
        val leaving = stack.removeAt(stack.size - 1)
        leaving.onHidden()
        (leaving.view.parent as? ViewGroup)?.removeView(leaving.view)
        leaving.onDestroyView()
        renderTop()
    }

    override fun setActiveTop(key: String) {
        currentKey = key
        highlightTop()
    }

    private fun highlightTop() {
        navPills.forEach { (key, pill) ->
            val active = key == currentKey
            // 始终挂 selector：inactive 时也要有焦点环，否则遥控器移到顶栏看不见焦点
            pill.isSelected = active
            pill.setTextColor(if (active) Theme.accent else Theme.TEXT_MUTED)
            pill.background = Theme.chipSelector(this, active)
        }
        settingsEntry.setTextColor(if (currentKey == "settings") Theme.accent else Theme.TEXT_MUTED)
    }

    private fun renderTop() {
        val top = stack.lastOrNull() ?: return
        (top.view.parent as? ViewGroup)?.removeView(top.view)
        contentFrame.removeAllViews()
        contentFrame.addView(top.view, FrameLayout.LayoutParams(-1, -1))
        top.onShown()
        val remembered = focusMemory[top.key]
        if (remembered != null && remembered.isAttachedToWindow && remembered.isShown) {
            remembered.requestFocus()
        } else {
            contentFrame.post { if (stack.lastOrNull() === top) focusInside(top.view) }
        }
    }

    private fun focusInside(view: View) {
        if (view.isFocusable && view.isShown) {
            view.requestFocus()
            return
        }
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val child = view.getChildAt(i)
                if (child.visibility != View.VISIBLE) continue
                if (child.isFocusable) {
                    child.requestFocus()
                    return
                }
                if (child is ViewGroup) focusInside(child)
                if (contentFrame.findFocus() != null) return
            }
        }
    }

    // ---------- 导航接口 ----------

    override fun toast(message: String) {
        toastView.text = message
        toastView.visibility = View.VISIBLE
        toastView.removeCallbacks(hideToast)
        toastView.postDelayed(hideToast, 2400)
    }

    override fun play(detail: VodDetail, lineIndex: Int, episodeIndex: Int) {
        push(PlayerScreen(this, detail, lineIndex, episodeIndex))
    }

    fun reloadChrome() {
        recreate()
    }

    // ---------- 按键 ----------

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        val top = stack.lastOrNull()
        if (top != null && top.onBack()) return
        if (stack.size > 1) {
            pop()
            return
        }
        super.onBackPressed()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val top = stack.lastOrNull()
            if (top != null && top.onKey(event.keyCode)) return true
        }
        return super.dispatchKeyEvent(event)
    }

    companion object {
        val TOP_ITEMS = linkedMapOf(
            "home:recommend" to "首页",
            "home:movie" to "电影",
            "home:tv" to "电视剧",
            "home:anime" to "动漫",
            "home:variety" to "综艺",
            "home:documentary" to "纪录片",
            "me:history" to "我的"
        )
    }
}
