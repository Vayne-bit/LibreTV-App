package app.jikan.tv.ui

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

// 海报图片：宽度由外部决定，高度固定按 2:3 撑开（网格里不用手算高度）
class PosterImageView(context: Context) : ImageView(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        super.onMeasure(
            widthMeasureSpec,
            MeasureSpec.makeMeasureSpec((width * 1.5f).toInt(), MeasureSpec.EXACTLY)
        )
    }
}

// 16:9 横图：用于「继续观看」卡片
class WideImageView(context: Context) : ImageView(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        super.onMeasure(
            widthMeasureSpec,
            MeasureSpec.makeMeasureSpec((width * 9 / 16), MeasureSpec.EXACTLY)
        )
    }
}

// 通用控件工厂：电视端不用 XML，全部代码建 View，尺寸统一走 Theme 缩放
object Widgets {
    const val POSTER_W = 132f

    fun dp(ctx: Context, value: Float): Int = Theme.px(ctx, value)

    fun text(
        ctx: Context,
        value: String,
        size: Float = 15f,
        color: Int = Theme.TEXT,
        bold: Boolean = false,
        maxLines: Int = 1
    ): TextView = TextView(ctx).apply {
        text = value
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_PX, Theme.textSize(ctx, size))
        typeface = if (bold) Theme.sansBold() else Theme.sans()
        this.maxLines = maxLines
        ellipsize = TextUtils.TruncateAt.END
        includeFontPadding = false
    }

    fun row(ctx: Context): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

    fun column(ctx: Context): LinearLayout = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
    }

    fun spacer(ctx: Context, width: Float = 0f, height: Float = 0f): View =
        View(ctx).apply { layoutParams = LinearLayout.LayoutParams(dp(ctx, width), dp(ctx, height)) }

    fun pill(
        ctx: Context,
        label: String,
        primary: Boolean = false,
        onClick: (View) -> Unit
    ): TextView = text(ctx, label, 15f, if (primary) Color.WHITE else Theme.TEXT, bold = true).apply {
        gravity = Gravity.CENTER
        setPadding(dp(ctx, 20f), dp(ctx, 11f), dp(ctx, 20f), dp(ctx, 11f))
        background = Theme.pillSelector(ctx, primary)
        isFocusable = true
        isFocusableInTouchMode = true
        setOnClickListener { onClick(it) }
        setOnFocusChangeListener { v, hasFocus ->
            val tv = v as TextView
            // 两种焦点背景都是亮色（纸白 / 强调色实心），焦点时统一用深色文字
            tv.setTextColor(if (hasFocus) Theme.BG else if (primary) Color.WHITE else Theme.TEXT)
            val target = if (hasFocus) 1.04f else 1f
            v.animate().scaleX(target).scaleY(target).setDuration(if (hasFocus) 130 else 100).start()
            if (hasFocus) v.requestRectangleOnScreen(
                android.graphics.Rect(0, 0, v.width, v.height + dp(ctx, 20f)), false
            )
        }
    }

    fun chip(ctx: Context, label: String, active: Boolean, onClick: (View) -> Unit): TextView =
        text(ctx, label, 14f, if (active) Theme.accent else Theme.TEXT_MUTED, bold = active).apply {
            gravity = Gravity.CENTER
            setPadding(dp(ctx, 14f), dp(ctx, 7f), dp(ctx, 14f), dp(ctx, 7f))
            background = Theme.chipSelector(ctx, active)
            isSelected = active
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener { onClick(it) }
            setOnFocusChangeListener { v, hasFocus ->
                (v as TextView).setTextColor(if (hasFocus) Theme.BG else if (active) Theme.accent else Theme.TEXT_MUTED)
                val target = if (hasFocus) 1.06f else 1f
                v.animate().scaleX(target).scaleY(target).setDuration(if (hasFocus) 130 else 100).start()
            }
        }

    fun rowTitle(ctx: Context, title: String, moreLabel: String? = null, onMore: (() -> Unit)? = null): View {
        val box = row(ctx)
        box.addView(text(ctx, title, 21f, Theme.TEXT, bold = true).apply { letterSpacing = 0.01f })
        box.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f))
        if (moreLabel != null && onMore != null) {
            val more = text(ctx, moreLabel, 13f, Theme.TEXT_MUTED).apply {
                gravity = Gravity.CENTER
                setPadding(dp(ctx, 12f), dp(ctx, 6f), dp(ctx, 12f), dp(ctx, 6f))
                background = Theme.chipSelector(ctx, false)
                isFocusable = true
                setOnClickListener { onMore() }
                setOnFocusChangeListener { v, hasFocus ->
                    (v as TextView).setTextColor(if (hasFocus) Theme.BG else Theme.TEXT_MUTED)
                }
            }
            box.addView(more)
        }
        return box
    }

    // 海报卡：横排和网格共用。width 传 0 表示 match_parent（网格用）
    fun posterCard(
        ctx: Context,
        title: String,
        subtitle: String,
        cover: String,
        rating: String,
        badge: String,
        width: Int,
        rank: Int = 0,
        onClick: () -> Unit
    ): View {
        val card = column(ctx).apply {
            isFocusable = true
            isFocusableInTouchMode = true
            setPadding(dp(ctx, 4f), dp(ctx, 4f), dp(ctx, 4f), dp(ctx, 8f))
            background = Theme.cardSelector(ctx, 12f)
            setOnClickListener { onClick() }
            Theme.attachFocusScale(this, 1.05f)
        }
        val thumb = FrameLayout(ctx)
        card.addView(thumb, LinearLayout.LayoutParams(if (width > 0) width else -1, -2))
        val image = PosterImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Theme.SURFACE_2)
        }
        // 圆角裁切，和 Web 端海报保持一致
        Theme.roundedOutline(image, Theme.px(ctx, 10f).toFloat())
        // 高度交给 PosterImageView 按 2:3 自己算，父容器跟着 wrap_content
        thumb.addView(image, FrameLayout.LayoutParams(-1, -2))
        ImageLoader.load(cover, image)
        if (rating.isNotEmpty()) {
            thumb.addView(text(ctx, rating, 13f, Theme.RATING_ON_MEDIA, bold = true).apply {
                background = Theme.solid(ctx, Color.parseColor("#99000000"), 6f)
                setPadding(dp(ctx, 7f), dp(ctx, 2f), dp(ctx, 7f), dp(ctx, 2f))
            }, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END).apply {
                topMargin = dp(ctx, 6f)
                rightMargin = dp(ctx, 6f)
            })
        }
        if (badge.isNotEmpty()) {
            thumb.addView(text(ctx, badge, 12f, Color.parseColor("#E6FFFFFF")).apply {
                gravity = Gravity.BOTTOM or Gravity.END
                setPadding(dp(ctx, 7f), dp(ctx, 2f), dp(ctx, 7f), dp(ctx, 4f))
                setBackgroundColor(Color.parseColor("#70000000"))
            }, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        }
        if (rank > 0) {
            thumb.addView(text(ctx, rank.toString(), 42f, if (rank <= 3) Theme.RATING_ON_MEDIA else Theme.TEXT, bold = true).apply {
                gravity = Gravity.BOTTOM or Gravity.START
                setPadding(dp(ctx, 8f), 0, dp(ctx, 8f), dp(ctx, 2f))
                setShadowLayer(dp(ctx, 6f).toFloat(), 0f, dp(ctx, 2f).toFloat(), Color.BLACK)
            }, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.START))
        }
        card.addView(text(ctx, title, 14f, Theme.TEXT, maxLines = 2).apply {
            setPadding(dp(ctx, 3f), dp(ctx, 8f), dp(ctx, 3f), 0)
        })
        if (subtitle.isNotEmpty()) {
            card.addView(text(ctx, subtitle, 12f, Theme.TEXT_FAINT).apply {
                setPadding(dp(ctx, 3f), dp(ctx, 3f), dp(ctx, 3f), 0)
            })
        }
        return card
    }

    // 继续观看 16:9 横图卡（底下是标题 + 进度文字）
    fun landscapeCard(
        ctx: Context,
        title: String,
        subtitle: String,
        cover: String,
        width: Int,
        onClick: () -> Unit
    ): View {
        val card = column(ctx).apply {
            isFocusable = true
            isFocusableInTouchMode = true
            setPadding(dp(ctx, 4f), dp(ctx, 4f), dp(ctx, 4f), dp(ctx, 8f))
            background = Theme.cardSelector(ctx, 12f)
            setOnClickListener { onClick() }
            Theme.attachFocusScale(this, 1.05f)
        }
        val thumb = FrameLayout(ctx)
        card.addView(thumb, LinearLayout.LayoutParams(if (width > 0) width else -1, -2))
        val image = WideImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Theme.SURFACE_2)
        }
        Theme.roundedOutline(image, Theme.px(ctx, 10f).toFloat())
        thumb.addView(image, FrameLayout.LayoutParams(-1, -2))
        ImageLoader.load(cover, image)
        card.addView(text(ctx, title, 14f, Theme.TEXT, maxLines = 1).apply {
            setPadding(dp(ctx, 3f), dp(ctx, 8f), dp(ctx, 3f), 0)
        })
        if (subtitle.isNotEmpty()) {
            card.addView(text(ctx, subtitle, 12f, Theme.TEXT_FAINT).apply {
                setPadding(dp(ctx, 3f), dp(ctx, 3f), dp(ctx, 3f), 0)
            })
        }
        return card
    }

    fun scrim(ctx: Context): View = View(ctx).apply {
        background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.parseColor("#F2000000"),
                Color.parseColor("#B3000000"),
                Color.parseColor("#00000000")
            )
        )
    }

    fun card(ctx: Context, radius: Float = 12f): LinearLayout = column(ctx).apply {
        background = Theme.cardSelector(ctx, radius)
        setPadding(dp(ctx, 16f), dp(ctx, 14f), dp(ctx, 16f), dp(ctx, 14f))
    }

    fun divider(ctx: Context): View = View(ctx).apply {
        setBackgroundColor(Theme.BORDER)
        layoutParams = LinearLayout.LayoutParams(-1, dp(ctx, 1f)).apply {
            topMargin = dp(ctx, 12f)
            bottomMargin = dp(ctx, 12f)
        }
    }
}
