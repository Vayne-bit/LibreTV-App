package app.jikan.tv

import app.jikan.tv.data.Pinyin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PinyinTest {
    @Test
    fun `首字母拼接`() {
        assertEquals("lbxx", Pinyin.initials("蜡笔小新"))
        assertEquals("yzy", Pinyin.initials("云之羽"))
        assertEquals("st", Pinyin.initials("三体"))
        assertEquals("st2023", Pinyin.initials("三体 2023"))
        assertEquals("theoffice", Pinyin.initials("The Office"))
        assertEquals("", Pinyin.initials(""))
    }

    @Test
    fun `首字母前缀匹配`() {
        assertTrue(Pinyin.matches("蜡笔小新", "lbxx"))
        assertTrue(Pinyin.matches("蜡笔小新", "LBX"))
        assertTrue(Pinyin.matches("两京十五日", "ljswr"))
        assertFalse(Pinyin.matches("蜡笔小新", "xyz"))
        // 中文关键词不走拼音分支
        assertFalse(Pinyin.matches("蜡笔小新", "蜡笔"))
        assertFalse(Pinyin.matches("蜡笔小新", ""))
    }
}
