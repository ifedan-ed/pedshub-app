// What the lock screen, the media notification, headphones, Bluetooth and
// cars see of Listen: ExoPlayer's queue of clips, presented as the section
// being read. Its position and length are the section's (the clip's start
// in its section plus the time into the clip, over the section's length),
// so the scrubber is the section, as on the website's lock screen
// (navigator.mediaSession's position state). Next and previous are
// sections, the skips ±10 s, and a scrub a time in the section: none of
// them is done here. They are passed to JavaScript (onRemote), which owns
// sections and pieces (src/lib/listen/engine.ts).
//
// Play and pause are the player's own when there is a clip to play, and are
// passed on too (as on iPhone), so JavaScript hears a Play while it waits
// for a piece or is held by another screen. At the end of the queue (the
// article finished, or the next piece still being made) and after an error
// there is no clip: Media3 would seek the ended player back to its start
// and replay the last piece (Util.handlePlayButtonAction). There Play is
// only passed on, and the engine decides: from the top at the end, Try
// again after an error, the piece being made when it comes.
package expo.modules.listenaudio

import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.FlagSet
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import kotlin.math.max

/** The lock screen's skips (the engine's SKIP_SECONDS). */
internal const val SKIP_SECONDS = 10.0

@OptIn(UnstableApi::class)
internal class SectionPlayer(
  private val exo: ExoPlayer,
  private val remote: (command: String, seconds: Double?) -> Unit
) : ForwardingPlayer(exo) {
  var sectionStartMs = 0L
  var sectionTotalMs = 0L
  var canNext = true
  var canPrevious = true

  private val listeners = mutableListOf<Player.Listener>()

  override fun addListener(listener: Player.Listener) {
    listeners.add(listener)
    super.addListener(listener)
  }

  override fun removeListener(listener: Player.Listener) {
    listeners.remove(listener)
    super.removeListener(listener)
  }

  override fun getAvailableCommands(): Player.Commands =
    super.getAvailableCommands().buildUpon()
      .addAll(
        Player.COMMAND_SEEK_TO_NEXT,
        Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
        Player.COMMAND_SEEK_TO_PREVIOUS,
        Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
        Player.COMMAND_SEEK_BACK,
        Player.COMMAND_SEEK_FORWARD,
        Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM
      )
      .build()

  override fun isCommandAvailable(command: Int): Boolean = availableCommands.contains(command)

  /** Whether ExoPlayer has a clip it could play now: not at the end of its queue, not failed. */
  private fun hasClip(): Boolean =
    exo.mediaItemCount > 0 && exo.playbackState != Player.STATE_ENDED && exo.playerError == null

  override fun play() {
    if (hasClip()) super.play()
    remote("play", null)
  }

  override fun pause() {
    super.pause()
    remote("pause", null)
  }

  override fun setPlayWhenReady(playWhenReady: Boolean) {
    if (playWhenReady) play() else pause()
  }

  // A Play at the end, or after an error, is the engine's (above): the ended
  // or failed player is neither sent back to its start nor prepared again.
  override fun seekToDefaultPosition() {
    if (hasClip()) super.seekToDefaultPosition()
  }

  override fun seekToDefaultPosition(mediaItemIndex: Int) {
    if (hasClip()) super.seekToDefaultPosition(mediaItemIndex)
  }

  override fun prepare() {
    if (hasClip()) super.prepare()
  }

  override fun hasNextMediaItem(): Boolean = canNext

  override fun hasPreviousMediaItem(): Boolean = canPrevious

  override fun seekToNext() = remote("next", null)

  override fun seekToNextMediaItem() = remote("next", null)

  override fun seekToPrevious() = remote("previous", null)

  override fun seekToPreviousMediaItem() = remote("previous", null)

  override fun seekForward() = remote("skipForward", SKIP_SECONDS)

  override fun seekBack() = remote("skipBackward", SKIP_SECONDS)

  override fun getSeekForwardIncrement(): Long = (SKIP_SECONDS * 1000).toLong()

  override fun getSeekBackIncrement(): Long = (SKIP_SECONDS * 1000).toLong()

  /** A scrub on the lock screen or the notification: a time in the section. */
  override fun seekTo(positionMs: Long) = remote("seekTo", max(0L, positionMs) / 1000.0)

  override fun getCurrentPosition(): Long = sectionStartMs + max(0L, exo.currentPosition)

  override fun getContentPosition(): Long = currentPosition

  override fun getBufferedPosition(): Long = sectionStartMs + max(0L, exo.bufferedPosition)

  override fun getContentBufferedPosition(): Long = bufferedPosition

  override fun getDuration(): Long = max(sectionTotalMs, currentPosition)

  override fun getContentDuration(): Long = duration

  override fun isCurrentMediaItemSeekable(): Boolean = true

  /** The section's start or length changed with no player event of its
   * own: the session is told, so it reads the position and length again. */
  fun sectionChanged() {
    if (Looper.myLooper() != applicationLooper) return
    val metadata = mediaMetadata
    val events = Player.Events(FlagSet.Builder().add(Player.EVENT_MEDIA_METADATA_CHANGED).build())
    listeners.toList().forEach {
      it.onMediaMetadataChanged(metadata)
      it.onEvents(this, events)
    }
  }
}
