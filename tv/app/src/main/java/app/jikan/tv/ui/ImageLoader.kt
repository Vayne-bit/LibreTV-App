package app.jikan.tv.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.widget.ImageView
import app.jikan.tv.net.Http
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

// 图片：内存 LruCache + 磁盘缓存 + 下采样。电视内存紧张，单张上限 720px 宽。
object ImageLoader {
    private val memory = object : LruCache<String, Bitmap>(20 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }
    private val executor = Executors.newFixedThreadPool(4)
    private val main = Handler(Looper.getMainLooper())
    private var dir: File? = null

    fun init(context: Context) {
        dir = File(context.cacheDir, "img").apply { mkdirs() }
    }

    fun load(url: String, target: ImageView) {
        target.tag = url
        if (url.isBlank()) {
            target.setImageDrawable(null)
            return
        }
        memory.get(url)?.let {
            target.setImageBitmap(it)
            return
        }
        val folder = dir ?: return
        executor.execute {
            val file = File(folder, hash(url))
            val bytes = if (file.exists() && file.length() > 0) {
                runCatching { file.readBytes() }.getOrNull()
            } else {
                Http.getBytes(url, headersOf(url))?.also { payload ->
                    runCatching { file.writeBytes(payload) }
                }
            } ?: return@execute
            val bitmap = decode(bytes) ?: return@execute
            memory.put(url, bitmap)
            main.post {
                if (target.tag == url) target.setImageBitmap(bitmap)
            }
        }
    }

    private fun decode(bytes: ByteArray): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (bounds.outWidth / sample > 720) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) }.getOrNull()
    }

    private fun hash(url: String): String {
        val digest = MessageDigest.getInstance("MD5").digest(url.toByteArray())
        val builder = StringBuilder(digest.size * 2)
        digest.forEach { builder.append(String.format("%02x", it)) }
        return builder.toString()
    }

    // 豆瓣图片有防盗链，不带 Referer 会返回 403；采集站图片带不带都无影响
    private fun headersOf(url: String): Map<String, String> =
        if (url.contains("doubanio.com")) mapOf("Referer" to "https://movie.douban.com/") else emptyMap()
}
