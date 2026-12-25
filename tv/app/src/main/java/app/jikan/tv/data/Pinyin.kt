package app.jikan.tv.data

import java.util.concurrent.ConcurrentHashMap

// 拼音首字母：GB2312 一级汉字按拼音排序，用 23 个边界字的编码区间定位首字母。
// 不用 java.text.Collator：纯 JVM 单测环境下它对中文不按拼音排，与 Android 行为不一致。
// 只用于「首字母前缀」匹配（lbxx -> 蜡笔小新）；全拼不匹配，多音字取一个默认读音。
object Pinyin {
    // 每个拼音首字母的起始汉字，值是它在 GB2312 里的双字节编码
    private val bounds: List<Pair<Char, Int>> = listOf(
        'a' to 0xB0A1, // 阿
        'b' to 0xB0CB, // 八
        'c' to 0xB2C1, // 嚓
        'd' to 0xB4EE, // 搭
        'e' to 0xB6F0, // 蛾
        'f' to 0xB7A2, // 发
        'g' to 0xB8C1, // 噶
        'h' to 0xB9FE, // 哈
        'j' to 0xBBF7, // 击
        'k' to 0xBFC4, // 喀
        'l' to 0xC0AC, // 垃
        'm' to 0xC2F0, // 吗
        'n' to 0xC4C3, // 拿
        'o' to 0xC5B6, // 哦
        'p' to 0xC5D9, // 啪
        'q' to 0xC6DA, // 期
        'r' to 0xC8BB, // 然
        's' to 0xC8F6, // 撒
        't' to 0xCBFB, // 塌
        'w' to 0xCDDA, // 挖
        'x' to 0xCEF4, // 昔
        'y' to 0xD1B9, // 压
        'z' to 0xD4D1  // 匝
    )

    private val cache = ConcurrentHashMap<String, String>()

    private fun gbCode(ch: Char): Int {
        // Android 与 JVM 都内置 GB2312；个别字不在 GB2312 里会编码失败，退回 GBK
        val bytes = try {
            ch.toString().toByteArray(charset("GB2312"))
        } catch (e: Exception) {
            try {
                ch.toString().toByteArray(charset("GBK"))
            } catch (e2: Exception) {
                return -1
            }
        }
        if (bytes.size != 2) return -1
        val high = bytes[0].toInt() and 0xFF
        val low = bytes[1].toInt() and 0xFF
        if (high < 0xB0 || high > 0xF7) return -1
        return (high shl 8) or low
    }

    fun initialOf(ch: Char): Char {
        if (ch in 'a'..'z') return ch
        if (ch in 'A'..'Z') return ch.lowercaseChar()
        if (ch in '0'..'9') return ch
        if (ch.code !in 0x3400..0x9FFF) return ' '
        val code = gbCode(ch)
        if (code < 0) return ' '
        var result = ' '
        for ((letter, start) in bounds) {
            if (code >= start) result = letter else break
        }
        return result
    }

    fun initials(text: String): String {
        if (text.isEmpty()) return ""
        val builder = StringBuilder(text.length)
        for (ch in text) {
            val letter = initialOf(ch)
            if (letter != ' ') builder.append(letter)
        }
        return builder.toString()
    }

    fun initialsCached(title: String): String {
        if (title.isEmpty()) return ""
        return cache.getOrPut(title) { initials(title) }
    }

    fun matches(title: String, query: String): Boolean {
        val key = query.trim().lowercase()
        if (key.isEmpty()) return false
        if (!key.all { it in 'a'..'z' || it in '0'..'9' }) return false
        val letters = initialsCached(title)
        return letters.isNotEmpty() && letters.startsWith(key)
    }
}
