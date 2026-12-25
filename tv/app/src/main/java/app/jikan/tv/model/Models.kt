package app.jikan.tv.model

data class Source(
    val key: String,
    val name: String,
    val api: String,
    val detail: String? = null,
    val adult: Boolean = false
)

data class VodItem(
    val id: String,
    val name: String,
    val pic: String = "",
    val remarks: String = "",
    val year: String = "",
    val type: String = "",
    val area: String = "",
    val sourceKey: String = "",
    val sourceName: String = ""
)

data class Episode(val name: String, val url: String)

data class PlayLine(val name: String, val episodes: List<Episode>)

data class VodDetail(
    val id: String,
    val name: String,
    val pic: String,
    val remarks: String,
    val year: String,
    val type: String,
    val area: String,
    val director: String,
    val actors: String,
    val intro: String,
    val lines: List<PlayLine>,
    val sourceKey: String,
    val sourceName: String
) {
    fun episodeCount(): Int = lines.maxOfOrNull { it.episodes.size } ?: 0
}

data class DoubanItem(
    val id: String,
    val title: String,
    val year: String = "",
    val rate: String = "",
    val cover: String = "",
    val subtitle: String = "",
    val isNew: Boolean = false,
    val kind: String = ""
)

data class DoubanDetail(
    val id: String,
    val kind: String,
    val title: String,
    val year: String,
    val rate: Double,
    val ratingCount: Int,
    val genres: List<String>,
    val countries: List<String>,
    val intro: String,
    val directors: List<String>,
    val actors: List<String>,
    val cover: String,
    val episodesCount: Int
)

data class HistoryEntry(
    val title: String,
    val sourceKey: String,
    val sourceName: String,
    val vodId: String,
    val cover: String,
    val episodeIndex: Int,
    val positionMs: Long,
    val durationMs: Long,
    val updatedAt: Long
)

data class FavoriteEntry(
    val title: String,
    val sourceKey: String,
    val sourceName: String,
    val vodId: String,
    val cover: String,
    val year: String,
    val updatedAt: Long
)
