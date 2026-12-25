package app.jikan.tv.ui

import java.text.SimpleDateFormat
import java.util.ArrayDeque
import java.util.Date
import java.util.Locale

// TV 端反馈问题只能拍照：把排查要看的现场数据集中在一个对象里，
// 「诊断信息」页一屏展示（不用滚动），用户拍一张照片就能把现场带回来。
object Diag {
    data class Playback(
        val title: String = "",
        val source: String = "",
        val line: String = "",
        val episode: Int = 0,
        val episodeCount: Int = 0,
        val state: String = "未播放",
        val positionMs: Long = 0L,
        val durationMs: Long = 0L,
        val startupMs: Long = -1L,
        val stalls: Int = 0,
        val budget: String = "0/2",
        val lastError: String = "",
        val updatedAt: Long = 0L
    )

    @Volatile
    var play = Playback()

    private val errors = ArrayDeque<String>()
    private const val MAX_ERRORS = 4

    @Synchronized
    fun addError(message: String) {
        val oneLine = message.replace('\n', ' ').trim().take(150)
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        errors.addFirst("$time  $oneLine")
        while (errors.size > MAX_ERRORS) errors.removeLast()
    }

    @Synchronized
    fun errorLines(): List<String> = errors.toList()

    fun clock(): String = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
}
