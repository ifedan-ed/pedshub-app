// Listen on Android: a queue of clip files in Media3's ExoPlayer (which goes
// from one to the next by itself, gaplessly, with JavaScript held back in
// the background), behind the section-shaped SectionPlayer, in a media
// session hosted by ListenPlaybackService (the media notification, the
// lock screen, Bluetooth and wired buttons). Everything runs on the main
// thread.
//
// What it does by itself (docs/limits.md, "App"):
// - Audio focus as media speech: a call or other media pauses it, it comes
//   back after a short loss (Media3 resumes after a transient loss), and for
//   speech it pauses rather than playing on quieter (A16).
// - Headphones unplugged or Bluetooth gone (ACTION_AUDIO_BECOMING_NOISY)
//   pause it (A15).
// - Position events four times a second while playing (POSITION_MS).
// - The app swiped away from recent apps ends Listen (A18,
//   ListenPlaybackService.onTaskRemoved).
// - The lock screen's and notification's picture is the app's launcher
//   icon, drawn once into the cache folder (ARTWORK_FILE, ARTWORK_PX). The
//   address JavaScript has for the app's icon is, in a store build's own
//   bundle, a resource name Media3 cannot open.
// - The engine's timers (wakeAfter): JavaScript's own are held back while
//   the app is in the background (React Native's JavaTimerManager pauses
//   with the activity), so its retries (A2, A9) are timed here, on the main
//   looper, and told as onWake.
package expo.modules.listenaudio

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min

@OptIn(UnstableApi::class)
internal object ListenPlayback {
  /** Four times a second. */
  private const val POSITION_MS = 250L
  private const val SESSION_ID = "pedshub-listen"
  /** The app's icon for the lock screen and notification, in the cache folder. */
  private const val ARTWORK_FILE = "listen-artwork.png"
  /** Its size, in pixels: the notification's large picture is at most this. */
  private const val ARTWORK_PX = 512

  var emit: ((String, Map<String, Any?>) -> Unit)? = null

  private var exo: ExoPlayer? = null
  private var section: SectionPlayer? = null
  internal var session: MediaSession? = null
  internal var service: ListenPlaybackService? = null

  private val handler = Handler(Looper.getMainLooper())
  private val wakes = mutableMapOf<Int, Runnable>()
  private val clips = mutableMapOf<String, ListenClipRecord>()
  private var currentId: String? = null
  private var nowPlaying: ListenNowPlayingRecord? = null
  private var rate = 1f
  private var muted = false
  private var artworkUri: Uri? = null
  private var active = false
  private var ended = false
  private var suppressed = false

  private data class Snap(val id: String, val timeMs: Long, val durationMs: Long, val playing: Boolean, val atMs: Long, val rate: Float)

  @Volatile private var snap = Snap("", 0, 0, false, 0, 1f)

  private val ticker = object : Runnable {
    override fun run() {
      updateSnap()
      tellPosition()
      if (exo?.isPlaying == true) handler.postDelayed(this, POSITION_MS)
    }
  }

  // ── the calls ──────────────────────────────────────────────────────────────

  fun start(appContext: Context, list: List<ListenClipRecord>, offset: Double, options: ListenStartOptions) {
    val player = exo ?: build(appContext)
    active = true
    ended = false
    suppressed = false
    rate = options.rate.toFloat().coerceIn(0.5f, 3f)
    muted = options.muted
    // The launcher icon, not options.artworkUri (see the top).
    artworkUri = artworkUri ?: iconArtwork(appContext)
    nowPlaying = null
    clips.clear()
    list.forEach { clips[it.id] = it }
    currentId = list.firstOrNull()?.id
    section?.canNext = options.canNext
    section?.canPrevious = options.canPrevious
    list.firstOrNull()?.let { setSection(it) }
    player.setMediaItems(list.map { itemOf(it) }, 0, max(0L, (offset * 1000).toLong()))
    player.playbackParameters = PlaybackParameters(rate, 1f)
    player.volume = if (muted) 0f else 1f
    player.prepare()
    player.playWhenReady = true
    ensureService(appContext)
    updateSnap()
  }

  fun append(clip: ListenClipRecord) {
    val player = exo ?: return
    if (!active) return
    clips[clip.id] = clip
    player.addMediaItem(itemOf(clip))
    if (ended) {
      // The queue ran out before this came: it plays now. The transition
      // tells JavaScript, as for any next clip.
      ended = false
      player.seekTo(player.mediaItemCount - 1, 0)
      player.play()
    }
  }

  fun play() {
    val player = exo ?: return
    if (player.mediaItemCount == 0 || ended) return
    if (player.playbackState == Player.STATE_IDLE) player.prepare()
    player.play()
  }

  fun pause() {
    exo?.pause()
    updateSnap()
  }

  fun stop() {
    active = false
    handler.removeCallbacks(ticker)
    session?.let { s ->
      try { service?.removeSession(s) } catch (_: Exception) { }
      s.release()
    }
    session = null
    exo?.release()
    exo = null
    section = null
    clips.clear()
    currentId = null
    nowPlaying = null
    ended = false
    service?.stopSelf()
    snap = Snap("", 0, 0, false, SystemClock.elapsedRealtime(), rate)
  }

  fun seek(seconds: Double) {
    val player = exo ?: return
    if (player.mediaItemCount == 0) return
    player.seekTo(max(0L, (seconds * 1000).toLong()))
    updateSnap()
    tellPosition()
  }

  fun setRate(value: Double) {
    rate = value.toFloat().coerceIn(0.5f, 3f)
    exo?.playbackParameters = PlaybackParameters(rate, 1f)
    updateSnap()
  }

  fun setMuted(value: Boolean) {
    muted = value
    exo?.volume = if (value) 0f else 1f
  }

  fun updateNowPlaying(info: ListenNowPlayingRecord) {
    nowPlaying = info
    section?.canNext = info.canNext
    section?.canPrevious = info.canPrevious
    currentId?.let { id -> clips[id]?.let { setSection(it) } }
    section?.sectionChanged()
  }

  fun position(): Map<String, Any> {
    val s = snap
    var time = s.timeMs.toDouble()
    if (s.playing) {
      // Between the player's own reports, where the voice must have got to.
      time += (SystemClock.elapsedRealtime() - s.atMs) * s.rate
      if (s.durationMs > 0) time = min(time, s.durationMs.toDouble())
    }
    return mapOf("id" to s.id, "time" to time / 1000.0, "duration" to s.durationMs / 1000.0, "playing" to s.playing)
  }

  /** onWake with `id` after `ms`, unless cancelled first. */
  fun wakeAfter(id: Int, ms: Double) {
    val run = Runnable {
      if (wakes.remove(id) != null) emit?.invoke("onWake", mapOf("id" to id))
    }
    wakes[id] = run
    handler.postDelayed(run, max(0L, ms.toLong()))
  }

  fun cancelWake(id: Int) {
    wakes.remove(id)?.let { handler.removeCallbacks(it) }
  }

  fun cancelWakes() {
    wakes.values.forEach { handler.removeCallbacks(it) }
    wakes.clear()
  }

  /** The app's launcher icon drawn into a PNG in the cache folder, once; null if it cannot be. */
  private fun iconArtwork(appContext: Context): Uri? {
    return try {
      val file = File(appContext.cacheDir, ARTWORK_FILE)
      if (!file.exists() || file.length() == 0L) {
        val icon = appContext.packageManager.getApplicationIcon(appContext.packageName)
        val bitmap = Bitmap.createBitmap(ARTWORK_PX, ARTWORK_PX, Bitmap.Config.ARGB_8888)
        icon.setBounds(0, 0, ARTWORK_PX, ARTWORK_PX)
        icon.draw(Canvas(bitmap))
        val part = File(appContext.cacheDir, "$ARTWORK_FILE.part")
        FileOutputStream(part).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
        if (!part.renameTo(file)) return null
      }
      Uri.fromFile(file)
    } catch (e: Exception) {
      null
    }
  }

  // ── the player ─────────────────────────────────────────────────────────────

  private fun build(appContext: Context): ExoPlayer {
    val attributes = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
      .build()
    val player = ExoPlayer.Builder(appContext)
      .setLooper(Looper.getMainLooper())
      // Full audio focus for long speech: paused by a call or other media,
      // and paused (not made quieter) for a navigation prompt.
      .setAudioAttributes(attributes, true)
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_LOCAL)
      .setSeekBackIncrementMs((SKIP_SECONDS * 1000).toLong())
      .setSeekForwardIncrementMs((SKIP_SECONDS * 1000).toLong())
      .build()
    player.addListener(listener)
    val wrapped = SectionPlayer(player) { command, seconds ->
      emit?.invoke("onRemote", if (seconds == null) mapOf("command" to command) else mapOf("command" to command, "seconds" to seconds))
    }
    val builder = MediaSession.Builder(appContext, wrapped).setId(SESSION_ID)
    appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)?.let { launch ->
      builder.setSessionActivity(
        PendingIntent.getActivity(appContext, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      )
    }
    exo = player
    section = wrapped
    session = builder.build()
    return player
  }

  /** The service that keeps it playing with the app out of sight. */
  private fun ensureService(appContext: Context) {
    val s = session ?: return
    val running = service
    if (running != null) {
      if (!running.isSessionAdded(s)) running.addSession(s)
      return
    }
    try {
      appContext.startService(Intent(appContext, ListenPlaybackService::class.java))
    } catch (e: Exception) {
      // Not allowed from the background: it plays on in the app, without
      // the notification, until the next start from the front.
    }
  }

  private fun itemOf(clip: ListenClipRecord): MediaItem {
    val metadata = MediaMetadata.Builder()
      .setTitle(clip.title)
      .setArtist(clip.artist)
      .setAlbumTitle(clip.artist)
      .setArtworkUri(artworkUri)
      .setMediaType(MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE)
      .build()
    return MediaItem.Builder()
      .setMediaId(clip.id)
      .setUri(Uri.parse(clip.uri))
      .setMediaMetadata(metadata)
      .build()
  }

  private fun setSection(clip: ListenClipRecord) {
    val mine = nowPlaying?.takeIf { it.id == clip.id }
    section?.sectionStartMs = ((mine?.sectionStart ?: clip.sectionStart) * 1000).toLong()
    section?.sectionTotalMs = ((mine?.sectionTotal ?: clip.sectionTotal) * 1000).toLong()
  }

  private val listener = object : Player.Listener {
    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
      // The first clip of a start is JavaScript's own doing.
      if (!active || reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED) return
      val id = mediaItem?.mediaId ?: return
      if (id == currentId) return
      val previous = currentId
      currentId = id
      ended = false
      clips[id]?.let { setSection(it) }
      updateSnap()
      emit?.invoke("onClip", mapOf("id" to id, "previousId" to previous))
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
      if (!active) return
      if (playbackState == Player.STATE_ENDED && !ended) {
        // The queue ran out: JavaScript plays on, or says the article is done.
        ended = true
        val previous = currentId
        currentId = null
        updateSnap()
        emit?.invoke("onClip", mapOf("id" to null, "previousId" to previous))
        return
      }
      if (playbackState == Player.STATE_READY) {
        updateSnap()
        tellPosition()
      }
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
      if (!active) return
      updateSnap()
      handler.removeCallbacks(ticker)
      if (isPlaying) handler.post(ticker)
      // The end of the queue stops it too; that is onClip's to say.
      if (ended) return
      val buffering = exo?.playbackState == Player.STATE_BUFFERING && exo?.playWhenReady == true
      emit?.invoke("onState", mapOf("playing" to (isPlaying || buffering), "buffering" to buffering))
    }

    override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
      if (!active || playWhenReady) return
      when (reason) {
        Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY ->
          emit?.invoke("onRoute", mapOf("reason" to "unplugged"))
        Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS ->
          emit?.invoke("onInterruption", mapOf("phase" to "began", "resumed" to false))
        // The listener's own pause, the end of the queue, a remote controller: theirs to tell.
        else -> {}
      }
    }

    override fun onPlaybackSuppressionReasonChanged(playbackSuppressionReason: Int) {
      if (!active) return
      val now = playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS
      if (now && !suppressed) {
        suppressed = true
        emit?.invoke("onInterruption", mapOf("phase" to "began", "resumed" to false))
      } else if (!now && suppressed) {
        suppressed = false
        emit?.invoke("onInterruption", mapOf("phase" to "ended", "resumed" to (exo?.playWhenReady == true)))
      }
    }

    override fun onPlayerError(error: PlaybackException) {
      if (!active) return
      emit?.invoke("onError", mapOf("id" to currentId, "message" to (error.message ?: "The clip could not be played")))
    }
  }

  private fun tellPosition() {
    val id = currentId ?: return
    val player = exo ?: return
    val duration = player.duration
    emit?.invoke(
      "onPosition",
      mapOf("id" to id, "time" to max(0L, player.currentPosition) / 1000.0, "duration" to if (duration == C.TIME_UNSET) 0.0 else duration / 1000.0)
    )
  }

  private fun updateSnap() {
    val player = exo
    if (player == null) {
      snap = Snap("", 0, 0, false, SystemClock.elapsedRealtime(), rate)
      return
    }
    val duration = player.duration
    snap = Snap(
      currentId ?: "",
      max(0L, player.currentPosition),
      if (duration == C.TIME_UNSET) 0 else duration,
      player.isPlaying && currentId != null,
      SystemClock.elapsedRealtime(),
      player.playbackParameters.speed
    )
  }

  // ── from the service ───────────────────────────────────────────────────────

  /** The app was swiped away: Listen ends with it. */
  fun taskRemoved() {
    stop()
  }
}
