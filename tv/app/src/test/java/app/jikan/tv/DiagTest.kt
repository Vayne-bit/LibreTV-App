package app.jikan.tv

import app.jikan.tv.ui.Diag
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DiagTest {
    @Test
    fun `错误日志只保留最近四条`() {
        repeat(6) { Diag.addError("错误 $it") }
        val lines = Diag.errorLines()
        assertEquals(4, lines.size)
        assertTrue(lines[0].endsWith("错误 5"))
        assertTrue(lines[3].endsWith("错误 2"))
    }
}
