package app.jikan.tv.ui

import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import app.jikan.tv.data.VodRepository
import app.jikan.tv.model.HistoryEntry
import app.jikan.tv.model.PlayLine
import app.jikan.tv.model.VodDetail
import app.jikan.tv.net.Http
import app.jikan.tv.playback.FailureKind
import app.jikan.tv.playback.SwitchIntel
import app.jikan.tv.storage.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 播放页：Media3（ExoPlayer）+ 自定义遥控器控制层。
// 默认 SurfaceView；部分老电视/乐视机型换台后画面比例异常，可在设置里切 TextureView。
// 卡顿或播放出错时按 SwitchIntel 的预算自动换源，手动换源不占预算。
class PlayerScreen(
    private val nav: Navigator,
    initialDetail: VodDetail,
    initialLine: Int,
    initialEpisode: Int,
    private val startPositionMs: Long = 0L
) : Screen {
    override val key = "player"

    private val ctx get() = nav.host
    private val scope = MainScope()
    private val handler = Handler(Looper.getMainLooper())

    private var detail: VodDetail = initialDetail
    private var lineIndex = initialLine.coerceIn(0, (initialDetail.lines.size - 1).coerceAtLeast(0))
    private var episodeIndex = initialEpisode
        .coerceIn(0, (initialDetail.lines.getOrNull(initialLine)?.episodes?.size ?: 1) - 1)
        .coerceAtLeast(0)

    private val root = FrameLayout(nav.host).apply { setBackgroundColor(Color.BLACK) }
    private val videoHost = VideoContainer(nav.host)
    private val overlay = FrameLayout(nav.host)
    private val topBar: LinearLayout
    private val bottomBar: LinearLayout
    private val panelHost: LinearLayout
    private val titleView: TextView
    private val subtitleView: TextView
    private val progress: ProgressBar
    private val timeView: TextView
    private val playButton: TextView
    private val speedButton: TextView
    private val aspectButton: TextView
    private val hintView: TextView
    private val bufferingView: ProgressBar
    private val focusTrap: View

    private var player: ExoPlayer? = null
    private var controlsVisible = true
    private var panel = ""
    private var speedIndex = 0
    private var autoSwitching = false
    private var preparedAt = 0L
    private var firstFrameAt = 0L
    private var playAccumMs = 0L
    private var lastSavedAt = 0L
    private var bufferingSince = 0L
    private var bufferingFromPosition = 0L
    private var pausedByHide = false
    private val stallWindow = ArrayList<Long>()
    private val speeds = listOf(1.0f, 1.25f, 1.5f, 2.0f)
    private val speedLabels = listOf("1.0", "1.25", "1.5", "2.0")
    private val aspectLabels = listOf("适应", "铺满", "拉伸")

    init {
        root.keepScreenOn = true
        titleView = Widgets.text(ctx, detail.name, 20f, Color.WHITE, bold = true)
        subtitleView = Widgets.text(ctx, "", 13f, Color.parseColor("#B8FFFFFF"))
        progress = ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000
            isFocusable = false
        }
        timeView = Widgets.text(ctx, "00:00 / 00:00", 12f, Color.parseColor("#B8FFFFFF"))
        playButton = Widgets.pill(ctx, "播放", primary = true) { togglePlay() }
        speedButton = Widgets.pill(ctx, "倍速 1.0", primary = false) { cycleSpeed() }
        aspectButton = Widgets.pill(ctx, "画面 适应", primary = false) { cycleAspect() }
        hintView = Widgets.text(ctx, "", 16f, Color.WHITE, bold = true).apply {
            background = Theme.pillSelector(ctx, false)
            setPadding(
                Theme.px(ctx, 20f), Theme.px(ctx, 10f),
                Theme.px(ctx, 20f), Theme.px(ctx, 10f)
            )
            visibility = View.GONE
        }
        bufferingView = ProgressBar(ctx).apply { visibility = View.GONE }
        focusTrap = View(ctx).apply {
            isFocusable = true
            isFocusableInTouchMode = true
            alpha = 0f
        }

        root.addView(videoHost, FrameLayout.LayoutParams(-1, -1))
        root.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        root.addView(focusTrap, FrameLayout.LayoutParams(1, 1))

        topBar = buildTopBar()
        overlay.addView(topBar, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))

        panelHost = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#CC000000"))
            setPadding(Theme.px(ctx, 34f), Theme.px(ctx, 14f), Theme.px(ctx, 34f), Theme.px(ctx, 14f))
            visibility = View.GONE
        }
        overlay.addView(panelHost, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply {
            bottomMargin = Theme.px(ctx, 92f)
        })

        bottomBar = buildBottomBar()
        overlay.addView(bottomBar, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))

        overlay.addView(hintView, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
        overlay.addView(
            bufferingView,
            FrameLayout.LayoutParams(Theme.px(ctx, 46f), Theme.px(ctx, 46f), Gravity.CENTER)
        )

        // 构造期间不碰 lazy 的监听器/计时器：等属性全部初始化完，下一帧再建播放器并起播
        applyAspect()
        root.post {
            createPlayer()
            updateChrome()
            playCurrent(startPositionMs)
            showControls()
        }
    }

    override val view: View get() = root

    private fun buildTopBar(): LinearLayout {
        val bar = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 40f), Theme.px(ctx, 22f), Theme.px(ctx, 40f), Theme.px(ctx, 26f))
            background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.parseColor("#CC000000"), Color.TRANSPARENT)
            )
        }
        bar.addView(titleView)
        bar.addView(subtitleView, LinearLayout.LayoutParams(-2, -2).apply {
            topMargin = Theme.px(ctx, 4f)
        })
        return bar
    }

    private fun buildBottomBar(): LinearLayout {
        val bar = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Theme.px(ctx, 34f), Theme.px(ctx, 10f), Theme.px(ctx, 34f), Theme.px(ctx, 20f))
            background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.BOTTOM_TOP,
                intArrayOf(Color.parseColor("#E6000000"), Color.TRANSPARENT)
            )
        }
        val progressRow = Widgets.row(ctx)
        progressRow.addView(progress, LinearLayout.LayoutParams(0, Theme.px(ctx, 4f), 1f))
        progressRow.addView(timeView, LinearLayout.LayoutParams(-2, -2).apply {
            leftMargin = Theme.px(ctx, 14f)
        })
        bar.addView(progressRow, LinearLayout.LayoutParams(-1, -2))

        val buttons = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 10f), 0, 0) }
        buttons.addView(playButton)
        buttons.addView(Widgets.pill(ctx, "上一集", false) { stepEpisode(-1) }, margin())
        buttons.addView(Widgets.pill(ctx, "下一集", false) { stepEpisode(1) }, margin())
        buttons.addView(Widgets.pill(ctx, "选集", false) { togglePanel("episodes") }, margin())
        buttons.addView(Widgets.pill(ctx, "换源", false) { togglePanel("sources") }, margin())
        buttons.addView(speedButton, margin())
        buttons.addView(aspectButton, margin())
        bar.addView(buttons, LinearLayout.LayoutParams(-1, -2))
        return bar
    }

    private fun margin(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(-2, -2).apply { leftMargin = Theme.px(ctx, 10f) }

    // ---------- 播放器 ----------

    private fun createPlayer() {
        releasePlayer()
        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent(Http.UA)
            .setConnectTimeoutMs(12000)
            .setReadTimeoutMs(20000)
            .setAllowCrossProtocolRedirects(true)
        val renderers = DefaultRenderersFactory(ctx).setEnableDecoderFallback(true)
        val loadControl = when (Store.bufferDepth) {
            1 -> DefaultLoadControl.Builder().setBufferDurationsMs(15000, 30000, 2500, 5000).build()
            2 -> DefaultLoadControl.Builder().setBufferDurationsMs(60000, 120000, 5000, 15000).build()
            else -> DefaultLoadControl.Builder().build()
        }
        val exo = ExoPlayer.Builder(ctx, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(httpFactory))
            .setLoadControl(loadControl)
            .build()
        exo.addListener(listener)
        player = exo
        attachSurface()
    }

    private fun attachSurface() {
        videoHost.removeAllViews()
        val exo = player ?: return
        if (Store.surfaceMode == 1) {
            val view = TextureView(ctx)
            videoHost.addView(view, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
            exo.setVideoTextureView(view)
        } else {
            val view = SurfaceView(ctx)
            videoHost.addView(view, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
            exo.setVideoSurfaceView(view)
        }
    }

    private fun currentLine(): PlayLine =
        detail.lines.getOrNull(lineIndex) ?: PlayLine("线路", emptyList())

    private fun workId(): String = SwitchIntel.workId(detail.name, episodeIndex)

    private fun playCurrent(positionMs: Long = 0L) {
        val exo = player ?: return
        val episode = currentLine().episodes.getOrNull(episodeIndex) ?: run {
            hint("这一集没有可播放地址")
            return
        }
        preparedAt = System.currentTimeMillis()
        firstFrameAt = 0L
        playAccumMs = 0L
        bufferingSince = 0L
        stallWindow.clear()
        Diag.play = Diag.Playback(
            title = detail.name,
            source = detail.sourceName,
            line = currentLine().name,
            episode = episodeIndex + 1,
            episodeCount = currentLine().episodes.size,
            state = "起播中",
            positionMs = positionMs,
            budget = SwitchIntel.budgetInfo(workId()),
            updatedAt = System.currentTimeMillis()
        )
        exo.setMediaItem(MediaItem.fromUri(episode.url), positionMs.coerceAtLeast(0L))
        exo.playWhenReady = true
        exo.prepare()
        updateChrome()
        handler.removeCallbacks(ticker)
        handler.post(ticker)
    }

    private fun togglePlay() {
        val exo = player ?: return
        if (exo.isPlaying) exo.pause() else exo.play()
        updateChrome()
        showControls()
    }

    private fun stepEpisode(delta: Int) {
        val line = currentLine()
        val next = (episodeIndex + delta).coerceIn(0, (line.episodes.size - 1).coerceAtLeast(0))
        if (next == episodeIndex) {
            hint(if (delta > 0) "已经是最后一集" else "已经是第一集")
            return
        }
        episodeIndex = next
        playCurrent(0)
    }

    private fun cycleSpeed() {
        speedIndex = (speedIndex + 1) % speeds.size
        player?.playbackParameters = PlaybackParameters(speeds[speedIndex])
        speedButton.text = "倍速 ${speedLabels[speedIndex]}"
        hint("倍速 ${speedLabels[speedIndex]}x")
    }

    // 画面比例：电视上 4:3 / 宽银幕片源被强行拉满会变形，给遥控器留一个手动口子
    private fun applyAspect() {
        videoHost.mode = Store.aspectMode
        videoHost.requestLayout()
        aspectButton.text = "画面 ${aspectLabels.getOrElse(Store.aspectMode) { "适应" }}"
    }

    private fun cycleAspect() {
        Store.aspectMode = (Store.aspectMode + 1) % aspectLabels.size
        applyAspect()
        hint("画面比例：${aspectLabels[Store.aspectMode]}")
        showControls()
    }

    // ---------- 自动换源 ----------

    // 监听器与 ticker 在 init 里就会被用到，声明位置靠后，用 lazy 避免字段还没赋值
    private val listener: Player.Listener by lazy {
        object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            val state = when (playbackState) {
                Player.STATE_BUFFERING -> "缓冲中"
                Player.STATE_READY -> "就绪"
                Player.STATE_ENDED -> "已播完"
                Player.STATE_IDLE -> "空闲"
                else -> Diag.play.state
            }
            Diag.play = Diag.play.copy(state = state)
            when (playbackState) {
                Player.STATE_BUFFERING -> {
                    if (bufferingSince == 0L) {
                        bufferingSince = System.currentTimeMillis()
                        bufferingFromPosition = player?.currentPosition ?: 0L
                        bufferingView.visibility = View.VISIBLE
                    }
                }
                Player.STATE_READY -> {
                    bufferingView.visibility = View.GONE
                    val since = bufferingSince
                    bufferingSince = 0L
                    if (since > 0 && bufferingFromPosition > 5000L) {
                        val lasted = System.currentTimeMillis() - since
                        if (lasted > 2500L) noteStall(lasted)
                    }
                }
                Player.STATE_ENDED -> {
                    bufferingView.visibility = View.GONE
                    onEpisodeEnded()
                }
                else -> bufferingView.visibility = View.GONE
            }
            updateChrome()
        }

        override fun onPlayerError(error: PlaybackException) {
            bufferingView.visibility = View.GONE
            hint("播放出错，正在尝试换源…")
            val message = (error.errorCodeName + " " + (error.message ?: "")).trim().take(120)
            Diag.play = Diag.play.copy(state = "出错", lastError = message)
            Diag.addError("播放出错 $message")
            SwitchIntel.recordFailure(detail.sourceKey, FailureKind.FIRST_SEGMENT, workId())
            attemptAutoSwitch("播放出错")
        }

        override fun onRenderedFirstFrame() {
            bufferingView.visibility = View.GONE
            if (firstFrameAt == 0L) {
                firstFrameAt = System.currentTimeMillis()
                val startup = (firstFrameAt - preparedAt).coerceAtLeast(0L)
                val height = player?.videoSize?.height ?: 0
                val rank = when {
                    height >= 2000 -> 4
                    height >= 1000 -> 3
                    height >= 700 -> 2
                    height > 0 -> 1
                    else -> null
                }
                SwitchIntel.recordSuccess(detail.sourceKey, workId(), startup, rank)
                Diag.play = Diag.play.copy(startupMs = startup)
            }
            updateChrome()
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) {
            if (videoSize.width > 0 && videoSize.height > 0) {
                videoHost.aspect = videoSize.width.toFloat() / videoSize.height
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (player?.playbackState != Player.STATE_ENDED) {
                Diag.play = Diag.play.copy(state = if (isPlaying) "播放中" else "已暂停")
            }
            updateChrome()
        }
        }
    }

    private fun noteStall(lastedMs: Long) {
        val now = System.currentTimeMillis()
        Diag.play = Diag.play.copy(stalls = Diag.play.stalls + 1)
        stallWindow.add(now)
        stallWindow.removeAll { now - it > 60000L }
        SwitchIntel.addStall(detail.sourceKey, workId(), (lastedMs / 1000.0).coerceAtLeast(1.0))
        if (stallWindow.size >= 4) attemptAutoSwitch("网络持续跟不上")
    }

    private fun attemptAutoSwitch(reason: String) {
        if (autoSwitching) return
        val work = workId()
        val decision = SwitchIntel.evaluateAutoSwitch(work)
        if (!decision.allowed) {
            hint(
                when (decision.reason) {
                    "limit" -> "本集自动换源已达上限，请手动换源"
                    "interval" -> "刚刚换过源，稍等再试"
                    else -> "暂时不能自动换源"
                }
            )
            return
        }
        autoSwitching = true
        hint("$reason，正在换源…")
        val position = player?.currentPosition ?: 0L
        val from = detail
        SwitchIntel.recordAutoSwitch(work, from.sourceKey)
        Diag.play = Diag.play.copy(budget = SwitchIntel.budgetInfo(work))
        SwitchIntel.recordFailure(from.sourceKey, FailureKind.STALL, work)
        scope.launch {
            val alts = withContext(Dispatchers.IO) {
                VodRepository.alternatives(from.name, from.sourceKey, work, episodeIndex)
            }
            autoSwitching = false
            val pick = alts.firstOrNull { it.episodeCount() > episodeIndex } ?: alts.firstOrNull()
            if (pick == null) {
                hint("没有找到可用的替代源")
                return@launch
            }
            detail = pick
            lineIndex = VodRepository.preferredLine(pick.lines)
            episodeIndex = episodeIndex.coerceIn(0, (currentLine().episodes.size - 1).coerceAtLeast(0))
            playCurrent(position)
            hint("已换到「${pick.sourceName}」")
            Diag.addError("自动换源 ${from.sourceName} → ${pick.sourceName}（$reason）")
            saveHistory()
        }
    }

    private fun onEpisodeEnded() {
        val line = currentLine()
        if (episodeIndex + 1 < line.episodes.size) {
            episodeIndex += 1
            playCurrent(0)
        } else {
            hint("已播完最后一集")
            saveHistory()
        }
    }

    // ---------- 控制层 ----------

    private val ticker: Runnable by lazy {
        object : Runnable {
            override fun run() {
                val exo = player
                if (exo != null) {
                    updateProgress(exo)
                    Diag.play = Diag.play.copy(
                        positionMs = exo.currentPosition.coerceAtLeast(0L),
                        durationMs = exo.duration.takeIf { it > 0 } ?: 0L
                    )
                    if (exo.isPlaying) {
                        playAccumMs += 500L
                        if (playAccumMs >= 10000L) {
                            SwitchIntel.addPlayTime(detail.sourceKey, workId(), 10.0)
                            playAccumMs -= 10000L
                        }
                    }
                    val now = System.currentTimeMillis()
                    if (now - lastSavedAt > 15000L) saveHistory()
                }
                handler.postDelayed(this, 500L)
            }
        }
    }

    private fun updateProgress(exo: ExoPlayer) {
        val duration = exo.duration.takeIf { it > 0 } ?: 0L
        val position = exo.currentPosition.coerceAtLeast(0L)
        progress.progress = if (duration > 0) ((position * 1000) / duration).toInt() else 0
        timeView.text = "${formatTime(position)} / ${formatTime(duration)}"
    }

    private fun formatTime(ms: Long): String {
        val total = (ms / 1000).coerceAtLeast(0)
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        return if (h > 0) String.format("%d:%02d:%02d", h, m, s) else String.format("%02d:%02d", m, s)
    }

    private fun updateChrome() {
        val line = currentLine()
        val episode = line.episodes.getOrNull(episodeIndex)
        val episodeLabel = episode?.name?.ifBlank { null } ?: "第${episodeIndex + 1}集"
        subtitleView.text = "${detail.sourceName} · ${line.name} · $episodeLabel"
        playButton.text = if (player?.isPlaying == true) "暂停" else "播放"
    }

    private fun showControls() {
        controlsVisible = true
        topBar.visibility = View.VISIBLE
        bottomBar.visibility = View.VISIBLE
        if (panel.isEmpty()) panelHost.visibility = View.GONE
        handler.removeCallbacks(hideControlsRunnable)
        handler.postDelayed(hideControlsRunnable, 5000L)
        if (panel.isEmpty()) playButton.requestFocus()
    }

    private val showControlsRunnable: Runnable by lazy { Runnable { showControls() } }

    private fun hideControls() {
        if (panel.isNotEmpty()) return
        controlsVisible = false
        topBar.visibility = View.GONE
        bottomBar.visibility = View.GONE
        focusTrap.requestFocus()
    }

    private val hideControlsRunnable = Runnable { hideControls() }

    private fun hint(text: String) {
        hintView.text = text
        hintView.visibility = View.VISIBLE
        handler.removeCallbacks(hintRunnable)
        handler.postDelayed(hintRunnable, 2200L)
    }

    private val hintRunnable = Runnable { hintView.visibility = View.GONE }

    private fun togglePanel(kind: String) {
        if (panel == kind) {
            closePanel()
            return
        }
        panel = kind
        panelHost.visibility = View.VISIBLE
        panelHost.removeAllViews()
        if (kind == "episodes") renderEpisodePanel() else renderSourcePanel()
        showControls()
        handler.removeCallbacks(hideControlsRunnable)
        panelHost.post {
            val first = panelHost.findFocus() ?: firstFocusable(panelHost)
            first?.requestFocus()
        }
    }

    private fun firstFocusable(parent: android.view.ViewGroup): View? {
        for (i in 0 until parent.childCount) {
            val child = parent.getChildAt(i)
            if (child.visibility != View.VISIBLE) continue
            if (child.isFocusable) return child
            if (child is android.view.ViewGroup) firstFocusable(child)?.let { return it }
        }
        return null
    }

    private fun closePanel() {
        panel = ""
        panelHost.removeAllViews()
        panelHost.visibility = View.GONE
        if (controlsVisible) playButton.requestFocus() else focusTrap.requestFocus()
    }

    private fun renderEpisodePanel() {
        panelHost.addView(
            Widgets.text(ctx, "选集 · ${currentLine().episodes.size} 集", 14f, Theme.TEXT_MUTED)
        )
        val track = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        currentLine().episodes.forEachIndexed { index, episode ->
            val label = episode.name.ifBlank { "第${index + 1}集" }
            track.addView(
                Widgets.chip(ctx, label, index == episodeIndex) {
                    episodeIndex = index
                    playCurrent(0)
                    closePanel()
                    showControls()
                },
                LinearLayout.LayoutParams(Theme.px(ctx, 74f), -2).apply {
                    rightMargin = Theme.px(ctx, 8f)
                    topMargin = Theme.px(ctx, 8f)
                }
            )
        }
        panelHost.addView(
            HorizontalScrollView(ctx).apply {
                isHorizontalScrollBarEnabled = false
                addView(track)
            },
            LinearLayout.LayoutParams(-1, -2)
        )
    }

    private fun renderSourcePanel() {
        panelHost.addView(Widgets.text(ctx, "线路", 14f, Theme.TEXT_MUTED))
        val lineRow = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 8f), 0, 0) }
        detail.lines.forEachIndexed { index, line ->
            lineRow.addView(
                Widgets.chip(ctx, "${line.name} (${line.episodes.size})", index == lineIndex) {
                    lineIndex = index
                    episodeIndex = episodeIndex.coerceIn(0, (line.episodes.size - 1).coerceAtLeast(0))
                    playCurrent(player?.currentPosition ?: 0L)
                    closePanel()
                    showControls()
                },
                LinearLayout.LayoutParams(-2, -2).apply { rightMargin = Theme.px(ctx, 8f) }
            )
        }
        panelHost.addView(lineRow)

        val otherRow = Widgets.row(ctx).apply { setPadding(0, Theme.px(ctx, 12f), 0, 0) }
        otherRow.addView(Widgets.text(ctx, "其它源：", 14f, Theme.TEXT_MUTED))
        val loading = Widgets.text(ctx, "正在查找…", 13f, Theme.TEXT_FAINT)
        otherRow.addView(loading)
        panelHost.addView(otherRow)

        val work = workId()
        scope.launch {
            val alts = withContext(Dispatchers.IO) {
                VodRepository.alternatives(detail.name, detail.sourceKey, work, episodeIndex)
            }
            if (panel != "sources") return@launch
            otherRow.removeView(loading)
            if (alts.isEmpty()) {
                otherRow.addView(Widgets.text(ctx, "没有找到其它可用源", 13f, Theme.TEXT_FAINT))
                return@launch
            }
            alts.take(8).forEach { alt ->
                val verdict = SwitchIntel.healthOf(alt.sourceKey, work)
                val label = if (verdict.cooled) "${alt.sourceName}（冷却中）" else alt.sourceName
                otherRow.addView(
                    Widgets.chip(ctx, label, false) {
                        val position = player?.currentPosition ?: 0L
                        detail = alt
                        lineIndex = VodRepository.preferredLine(alt.lines)
                        episodeIndex = episodeIndex.coerceIn(
                            0,
                            (currentLine().episodes.size - 1).coerceAtLeast(0)
                        )
                        playCurrent(position)
                        closePanel()
                        showControls()
                        hint("已切换到「${alt.sourceName}」")
                    },
                    LinearLayout.LayoutParams(-2, -2).apply {
                        rightMargin = Theme.px(ctx, 8f)
                        topMargin = Theme.px(ctx, 6f)
                    }
                )
            }
        }
    }

    // ---------- 按键 ----------

    override fun onKey(keyCode: Int): Boolean {
        val focused = root.findFocus()
        val onControl = focused != null && focused !== focusTrap && focused.isFocusable
        // 焦点在按钮/面板上时交给系统做方向导航和点击
        if (onControl && keyCode != KeyEvent.KEYCODE_MENU) return false
        return when (keyCode) {
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                if (!controlsVisible) showControls() else togglePlay()
                true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                seekBy(-10000L, "快退 10 秒")
                true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                seekBy(10000L, "快进 10 秒")
                true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                togglePanel("episodes")
                true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                togglePanel("sources")
                true
            }
            KeyEvent.KEYCODE_MENU -> {
                if (controlsVisible) hideControls() else showControls()
                true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                togglePlay()
                true
            }
            KeyEvent.KEYCODE_MEDIA_NEXT -> {
                stepEpisode(1)
                true
            }
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> {
                stepEpisode(-1)
                true
            }
            else -> false
        }
    }

    private fun seekBy(delta: Long, label: String) {
        val exo = player ?: return
        val duration = exo.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
        val target = (exo.currentPosition + delta).coerceIn(0L, duration)
        exo.seekTo(target)
        hint(label)
        showControls()
    }

    override fun onBack(): Boolean {
        if (panel.isNotEmpty()) {
            closePanel()
            return true
        }
        if (controlsVisible) {
            hideControls()
            return true
        }
        return false
    }

    // ---------- 生命周期 ----------

    override fun onShown() {
        if (pausedByHide) {
            player?.play()
            pausedByHide = false
        }
        handler.post(showControlsRunnable)
    }

    override fun onHidden() {
        pausedByHide = player?.isPlaying == true
        player?.pause()
        saveHistory()
        handler.removeCallbacks(hideControlsRunnable)
        handler.removeCallbacks(hintRunnable)
    }

    override fun onDestroyView() {
        saveHistory()
        handler.removeCallbacksAndMessages(null)
        releasePlayer()
        scope.cancel()
    }

    private fun saveHistory() {
        val exo = player ?: return
        val position = exo.currentPosition
        val duration = exo.duration.takeIf { it > 0 } ?: 0L
        if (position <= 0 && duration <= 0) return
        Store.upsertHistory(
            HistoryEntry(
                title = detail.name,
                sourceKey = detail.sourceKey,
                sourceName = detail.sourceName,
                vodId = detail.id,
                cover = detail.pic,
                episodeIndex = episodeIndex,
                positionMs = position,
                durationMs = duration,
                updatedAt = System.currentTimeMillis()
            )
        )
        lastSavedAt = System.currentTimeMillis()
    }

    private fun releasePlayer() {
        handler.removeCallbacks(ticker)
        val exo = player ?: return
        player = null
        exo.removeListener(listener)
        exo.stop()
        exo.release()
        videoHost.removeAllViews()
    }
}
