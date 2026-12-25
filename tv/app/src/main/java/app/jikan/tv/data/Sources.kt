package app.jikan.tv.data

import app.jikan.tv.model.Source
import app.jikan.tv.storage.Store

// 内置采集源，与 Web 端 public/js/config.js 的 API_SITES 保持一致。
object Sources {
    val builtIn: List<Source> = listOf(
        Source("dyttzy", "电影天堂资源", "http://caiji.dyttzyapi.com"),
        Source("ruyi", "如意资源", "https://cj.rycjapi.com"),
        Source("bfzy", "暴风资源", "https://bfzyapi.com"),
        Source("tyyszy", "天涯资源", "https://tyyszy.com"),
        Source("xiaomaomi", "小猫咪资源", "https://zy.xiaomaomi.cc"),
        Source("ffzy", "非凡影视", "http://ffzy5.tv"),
        Source("heimuer", "黑木耳", "https://json.heimuer.xyz", "https://heimuer.tv"),
        Source("zy360", "360资源", "https://360zy.com"),
        Source("wolong", "卧龙资源", "https://wolongzyw.com"),
        Source("hwba", "华为吧资源", "https://cjhwba.com"),
        Source("jisu", "极速资源", "https://jszyapi.com"),
        Source("dbzy", "豆瓣资源", "https://dbzy.com"),
        Source("mozhua", "魔爪资源", "https://mozhuazy.com"),
        Source("mdzy", "魔都资源", "https://www.mdzyapi.com"),
        Source("zuid", "最大资源", "https://api.zuidapi.com"),
        Source("yinghua", "樱花资源", "https://m3u8.apiyhzy.com"),
        Source("baidu", "百度云资源", "https://api.apibdzy.com"),
        Source("wujin", "无尽资源", "https://api.wujinapi.me"),
        Source("wwzy", "旺旺短剧", "https://wwzy.tv"),
        Source("ikun", "iKun资源", "https://ikunzyapi.com")
    )

    fun all(): List<Source> = builtIn + Store.customSources

    fun enabled(): List<Source> {
        val keys = Store.enabledSourceKeys
        return all().filter { it.key in keys }
    }

    fun byKey(key: String): Source? = all().firstOrNull { it.key == key }
}
