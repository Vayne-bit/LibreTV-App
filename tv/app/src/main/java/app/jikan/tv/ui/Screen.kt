package app.jikan.tv.ui

import android.content.Context
import android.view.View
import app.jikan.tv.model.VodDetail

// 页面：每个页面自己构建 View，MainActivity 负责压栈、返回栈和焦点恢复。
interface Screen {
    val key: String
    val view: View
    fun onShown() {}
    fun onHidden() {}
    // 页面被真正销毁时调用（退栈、换根页面）：播放器释放、协程取消放这里
    fun onDestroyView() {}
    fun onBack(): Boolean = false
    fun onKey(keyCode: Int): Boolean = false
}

interface Navigator {
    val host: Context
    fun push(screen: Screen)
    fun pop()
    fun switchRoot(rootKey: String, screen: Screen)
    fun toast(message: String)
    fun play(detail: VodDetail, lineIndex: Int, episodeIndex: Int)
    fun setActiveTop(key: String)
}

// 搜索建议池：首页/频道加载过的豆瓣片名，用于电视端拼音首字母提示
object Suggest {
    private const val LIMIT = 400
    private val titles = LinkedHashSet<String>()

    @Synchronized
    fun addAll(values: Collection<String>) {
        values.forEach { title ->
            if (title.isNotBlank() && titles.size < LIMIT) titles.add(title)
        }
    }

    @Synchronized
    fun all(): List<String> = titles.toList()

    @Synchronized
    fun query(input: String, limit: Int = 8): List<String> {
        val key = input.trim()
        if (key.isEmpty()) return emptyList()
        val lower = key.lowercase()
        val chinese = !lower.all { it in 'a'..'z' || it in '0'..'9' }
        return titles.filter { title ->
            if (chinese) title.contains(key) else app.jikan.tv.data.Pinyin.matches(title, lower)
        }.take(limit)
    }
}
