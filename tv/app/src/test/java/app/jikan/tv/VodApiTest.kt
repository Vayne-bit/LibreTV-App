package app.jikan.tv

import app.jikan.tv.data.VodApi
import app.jikan.tv.model.Source
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VodApiTest {
    private val source = Source("demo", "演示源", "https://demo.example")

    // Kotlin 里 $ 是字符串模板起始符（raw string 也一样），拼采集站协议里的 $$$ 和「集名$地址」时用常量避坑
    private val D = "$"
    private val SEP = D + D + D

    @Test
    fun `search url 只拼域名与标准路径`() {
        assertEquals(
            "https://demo.example/api.php/provide/vod/?ac=videolist&wd=%E4%B8%89%E4%BD%93",
            VodApi.searchUrl(source, "三体")
        )
        assertEquals(
            "https://demo.example/api.php/provide/vod/?ac=videolist&wd=abc&pg=2",
            VodApi.searchPageUrl(source, "abc", 2)
        )
    }

    @Test
    fun `detail 优先用 detail 地址`() {
        val withDetail = source.copy(detail = "https://detail.example")
        assertTrue(VodApi.detailUrl(withDetail, "42").startsWith("https://detail.example"))
        assertTrue(VodApi.detailUrl(source, "42").startsWith("https://demo.example"))
    }

    @Test
    fun `标题归一化去空白与标点`() {
        assertEquals("两京十五日", VodApi.normalizeTitle(" 两京·十五日 "))
        assertEquals("theoffice", VodApi.normalizeTitle("The Office"))
        assertEquals("", VodApi.normalizeTitle("  "))
    }

    @Test
    fun `解析搜索结果`() {
        val body = """
            {"code":1,"pagecount":3,"list":[
              {"vod_id":1,"vod_name":"三体","vod_pic":"https://x/a.jpg","vod_remarks":"全30集","vod_year":"2023","type_name":"科幻"},
              {"vod_id":2,"vod_name":"","vod_pic":"","vod_remarks":"","vod_year":"","type_name":"剧情"}
            ]}
        """.trimIndent()
        val items = VodApi.parseSearch(body, source)
        assertEquals(1, items.size)
        assertEquals("三体", items[0].name)
        assertEquals("demo", items[0].sourceKey)
        assertEquals(3, VodApi.pageCount(body))
    }

    @Test
    fun `解析播放线路并按线路名对齐`() {
        val from = "m3u8" + SEP + "备用"
        val urls = "第1集" + D + "https://a/1.m3u8#第2集" + D + "https://a/2.m3u8" +
            SEP + "第1集" + D + "https://b/1.m3u8"
        val lines = VodApi.parsePlayLines(from, urls)
        assertEquals(2, lines.size)
        assertEquals("m3u8", lines[0].name)
        assertEquals(2, lines[0].episodes.size)
        assertEquals("https://a/2.m3u8", lines[0].episodes[1].url)
        assertEquals("备用", lines[1].name)
        assertEquals(1, lines[1].episodes.size)
    }

    @Test
    fun `非 http 地址被丢弃`() {
        val urls = "第1集" + D + "ftp://a/1.mp4#第2集" + D + "https://a/2.m3u8"
        val lines = VodApi.parsePlayLines("线路", urls)
        assertEquals(1, lines.size)
        assertEquals(1, lines[0].episodes.size)
    }

    @Test
    fun `解析详情并剥离 html`() {
        val body = """
            {"list":[{"vod_id":9,"vod_name":"示例","vod_pic":"https://x/p.jpg","vod_remarks":"更新至2集",
              "vod_year":"2024","type_name":"国产剧","vod_area":"中国大陆","vod_director":"张三",
              "vod_actor":"李四,王五","vod_content":"<p>简介&nbsp;内容</p>",
              "vod_play_from":"m3u8","vod_play_url":"第1集${D}https://a/1.m3u8"}]}
        """.trimIndent()
        val detail = VodApi.parseDetail(body, source)
        assertEquals("示例", detail?.name)
        assertEquals("张三", detail?.director)
        assertEquals("国产剧", detail?.type)
        assertEquals("简介 内容", detail?.intro)
        assertEquals(1, detail?.episodeCount())
        assertNull(VodApi.parseDetail("{\"msg\":\"no\"}", source))
    }
}
