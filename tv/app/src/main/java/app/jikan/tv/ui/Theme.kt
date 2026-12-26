package app.jikan.tv.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.view.View
import android.view.ViewOutlineProvider
import android.view.animation.DecelerateInterpolator
import app.jikan.tv.storage.Store
import kotlin.math.max
import kotlin.math.roundToInt

// 视觉规范：960×540 设计基准按真实像素缩放（不信任盒子上报的 dpi），
// 焦点态统一为强调色描边 + 轻微放大，和 Web 大屏端保持同一套观感。
object Theme {
    val BG = Color.parseColor("#070709")
    val BG_ELEV = Color.parseColor("#0f0f14")
    val SURFACE = Color.parseColor("#15151c")
    val SURFACE_2 = Color.parseColor("#1e1e28")
    val SURFACE_3 = Color.parseColor("#282833")
    val BORDER = Color.parseColor("#2b2b36")
    val TEXT = Color.parseColor("#f5f2ec")
    val TEXT_MUTED = Color.parseColor("#a6a095")
    val TEXT_FAINT = Color.parseColor("#857f75")
    val RATING = Color.parseColor("#f4bd62")
    val RATING_ON_MEDIA = Color.parseColor("#f4bd62")
    val DANGER = Color.parseColor("#f87171")

    val accents = linkedMapOf(
        "rose" to "#fb7299",
        "bamboo" to "#79d4a1",
        "sky" to "#38bdf8",
        "amber" to "#f4bd62",
        "violet" to "#a78bfa",
        "crimson" to "#f3705e"
    )

    val accent: Int
        get() = Color.parseColor(accents[Store.accent] ?: "#fb7299")

    fun accentNamed(name: String): Int = Color.parseColor(accents[name] ?: "#fb7299")

    fun alpha(color: Int, value: Float): Int =
        (color and 0x00FFFFFF) or ((value.coerceIn(0f, 1f) * 255f).roundToInt() shl 24)

    private var cachedWidth = 0
    private var cachedScale = 1f

    fun scale(context: Context): Float {
        val width = max(context.resources.displayMetrics.widthPixels, context.resources.displayMetrics.heightPixels)
        if (width != cachedWidth || cachedScale <= 0f) {
            cachedWidth = width
            cachedScale = (width / 960f).coerceIn(1f, 3.2f)
        }
        return cachedScale
    }

    fun px(context: Context, value: Float): Int = (value * scale(context)).roundToInt()

    // 字号额外叠加用户选择的「标准 / 大号 / 特大号」
    fun textSize(context: Context, value: Float): Float = value * scale(context) * fontScale()

    fun fontScale(): Float = when (Store.fontSize) {
        1 -> 1.14f
        2 -> 1.3f
        else -> 1f
    }

    // 和 Web 大屏一致：标题用真字重黑体，不再用 Android 衬线回退（不同盒子字重不一，显得廉价）
    fun display(): Typeface = Typeface.create("sans-serif", Typeface.BOLD)
    fun sans(): Typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
    fun sansBold(): Typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)

    fun solid(ctx: Context, color: Int, radius: Float = 0f): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        cornerRadius = px(ctx, radius).toFloat()
    }

    fun cardSelector(context: Context, radius: Float = 10f): StateListDrawable {
        val r = px(context, radius).toFloat()
        val focused = GradientDrawable().apply {
            setColor(SURFACE_2)
            cornerRadius = r
            setStroke(px(context, 2.5f), accent)
        }
        val normal = GradientDrawable().apply {
            setColor(SURFACE)
            cornerRadius = r
            setStroke(px(context, 1f), BORDER)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            addState(intArrayOf(), normal)
        }
    }

    // 胶囊按钮：primary = 实心强调色，焦点态反白
    fun pillSelector(context: Context, primary: Boolean): StateListDrawable {
        val r = px(context, 22f).toFloat()
        val focusedPrimary = GradientDrawable().apply {
            setColor(Color.parseColor("#f4f1ea"))
            cornerRadius = r
            setStroke(px(context, 2.5f), accent)
        }
        val focusedGhost = GradientDrawable().apply {
            setColor(alpha(accent, 0.2f))
            cornerRadius = r
            setStroke(px(context, 2.5f), accent)
        }
        val normalPrimary = GradientDrawable().apply {
            setColor(accent)
            cornerRadius = r
        }
        val normalGhost = GradientDrawable().apply {
            setColor(SURFACE_2)
            cornerRadius = r
            setStroke(px(context, 1f), BORDER)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), if (primary) focusedPrimary else focusedGhost)
            addState(intArrayOf(), if (primary) normalPrimary else normalGhost)
        }
    }

    // 选中态（非焦点）用强调色描边；焦点态直接实心强调色，遥控器上最醒目
    fun chipSelector(context: Context, active: Boolean = false): StateListDrawable {
        val r = px(context, 16f).toFloat()
        val focused = GradientDrawable().apply {
            setColor(accent)
            cornerRadius = r
            setStroke(px(context, 2.5f), accent)
        }
        val selected = GradientDrawable().apply {
            setColor(alpha(accent, 0.22f))
            cornerRadius = r
            setStroke(px(context, 1.5f), accent)
        }
        val normal = GradientDrawable().apply {
            setColor(SURFACE_2)
            cornerRadius = r
            setStroke(px(context, 1f), BORDER)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            if (active) addState(intArrayOf(android.R.attr.state_selected), selected)
            addState(intArrayOf(), normal)
        }
    }

    fun attachFocusScale(view: View, factor: Float = 1.04f) {
        view.setOnFocusChangeListener { v, hasFocus ->
            val target = if (hasFocus) factor else 1f
            v.animate()
                .scaleX(target)
                .scaleY(target)
                .setDuration(if (hasFocus) 130 else 100)
                .setInterpolator(DecelerateInterpolator())
                .start()
            v.translationZ = if (hasFocus) Theme.px(v.context, 6f).toFloat() else 0f
            if (hasFocus) {
                v.requestRectangleOnScreen(
                    android.graphics.Rect(0, 0, v.width, v.height + Theme.px(v.context, 24f)),
                    false
                )
            }
        }
    }

    fun roundedOutline(view: View, radius: Float) {
        val r = radius
        view.outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(target: View, outline: Outline) {
                outline.setRoundRect(0, 0, target.width, target.height, r)
            }
        }
        view.clipToOutline = true
    }
}
