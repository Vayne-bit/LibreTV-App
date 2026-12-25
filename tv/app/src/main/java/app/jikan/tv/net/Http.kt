package app.jikan.tv.net

import android.content.Context
import okhttp3.Cache
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

// 统一网络层：内置 UA、OkHttp 磁盘缓存（图片/接口复用），超时按调用覆盖。
object Http {
    const val UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"

    @Volatile
    private var client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    fun init(context: Context) {
        val cache = Cache(File(context.cacheDir, "http"), 80L * 1024 * 1024)
        client = OkHttpClient.Builder()
            .cache(cache)
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    fun get(url: String, headers: Map<String, String> = emptyMap(), timeoutSec: Long = 15): String? {
        val bytes = getBytes(url, headers, timeoutSec) ?: return null
        return runCatching { String(bytes, Charsets.UTF_8) }.getOrNull()
    }

    fun getBytes(url: String, headers: Map<String, String> = emptyMap(), timeoutSec: Long = 15): ByteArray? {
        val builder = Request.Builder().url(url).header("User-Agent", UA).get()
        headers.forEach { (key, value) -> builder.header(key, value) }
        val request = builder.build()
        return try {
            val call = client.newBuilder()
                .connectTimeout(timeoutSec, TimeUnit.SECONDS)
                .readTimeout(timeoutSec, TimeUnit.SECONDS)
                .build()
                .newCall(request)
            call.execute().use { response ->
                if (!response.isSuccessful) null else response.body?.bytes()
            }
        } catch (e: Exception) {
            null
        }
    }
}
