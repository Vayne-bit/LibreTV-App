package app.jikan.tv.ui

import android.content.Context
import android.widget.FrameLayout

// 视频画布：按片源画面比例摆放播放 View。
// mode：0 适应（留黑边、完整显示）/ 1 铺满（裁切）/ 2 拉伸（铺满但会变形）。
// 电视上 4:3、2.35:1 片源很常见，默认「适应」，避免默认拉满造成变形。
class VideoContainer(context: Context) : FrameLayout(context) {
    var aspect: Float = 0f
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    var mode: Int = 0
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        val child = getChildAt(0)
        if (child == null || width == 0 || height == 0) {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            return
        }
        var childWidth = width
        var childHeight = height
        if (aspect > 0f && mode != 2) {
            val widerThanVideo = width.toFloat() / height > aspect
            if (mode == 0) {
                if (widerThanVideo) {
                    childHeight = height
                    childWidth = (height * aspect).toInt().coerceAtMost(width)
                } else {
                    childWidth = width
                    childHeight = (width / aspect).toInt().coerceAtMost(height)
                }
            } else {
                // 铺满：短边对齐，超出的部分被父容器裁掉
                if (widerThanVideo) {
                    childWidth = width
                    childHeight = (width / aspect).toInt()
                } else {
                    childHeight = height
                    childWidth = (height * aspect).toInt()
                }
            }
        }
        child.measure(
            MeasureSpec.makeMeasureSpec(childWidth, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(childHeight, MeasureSpec.EXACTLY)
        )
        setMeasuredDimension(width, height)
    }
}
