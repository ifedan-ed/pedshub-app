// The Listen player's Android side: the calls and events of
// src/ListenAudio.types.ts over ListenPlayback (ListenPlayback.kt). Media3
// players are used on the main thread only, so every call is handed to it;
// `position` is read from the last snapshot, so the highlight's frame loop
// never waits on the player.
package expo.modules.listenaudio

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.launch

class ListenClipRecord : Record {
  @Field var id: String = ""
  @Field var uri: String = ""
  @Field var title: String = ""
  @Field var artist: String = ""
  @Field var sectionStart: Double = 0.0
  @Field var sectionTotal: Double = 0.0
}

class ListenStartOptions : Record {
  @Field var rate: Double = 1.0
  @Field var muted: Boolean = false
  @Field var artworkUri: String? = null
  @Field var canPrevious: Boolean = true
  @Field var canNext: Boolean = true
}

class ListenNowPlayingRecord : Record {
  @Field var id: String = ""
  @Field var sectionStart: Double = 0.0
  @Field var sectionTotal: Double = 0.0
  @Field var canPrevious: Boolean = true
  @Field var canNext: Boolean = true
  // iPhone's; Android draws its own (ListenPlayback.iconArtwork).
  @Field var artworkUri: String? = null
}

@OptIn(UnstableApi::class)
class ListenAudioModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Runs `block` on the main thread, and returns at once. */
  private fun onMain(block: () -> Unit) {
    appContext.mainQueue.launch { block() }
  }

  override fun definition() = ModuleDefinition {
    Name("ListenAudio")

    Events("onClip", "onState", "onPosition", "onRemote", "onInterruption", "onRoute", "onError", "onWake")

    OnCreate {
      ListenPlayback.emit = { name, body -> sendEvent(name, body) }
    }

    OnDestroy {
      ListenPlayback.emit = null
      onMain {
        ListenPlayback.stop()
        ListenPlayback.cancelWakes()
      }
    }

    AsyncFunction("start") { clips: List<ListenClipRecord>, offset: Double, options: ListenStartOptions ->
      ListenPlayback.start(context.applicationContext, clips, offset, options)
      mapOf("playing" to true)
    }.runOnQueue(Queues.MAIN)

    Function("append") { clip: ListenClipRecord ->
      onMain { ListenPlayback.append(clip) }
    }

    Function("play") {
      onMain { ListenPlayback.play() }
    }

    Function("pause") {
      onMain { ListenPlayback.pause() }
    }

    Function("stop") {
      onMain { ListenPlayback.stop() }
    }

    AsyncFunction("seek") { seconds: Double ->
      ListenPlayback.seek(seconds)
    }.runOnQueue(Queues.MAIN)

    Function("setRate") { rate: Double ->
      onMain { ListenPlayback.setRate(rate) }
    }

    Function("setMuted") { muted: Boolean ->
      onMain { ListenPlayback.setMuted(muted) }
    }

    Function("updateNowPlaying") { info: ListenNowPlayingRecord ->
      onMain { ListenPlayback.updateNowPlaying(info) }
    }

    // The engine's timers, which must run with the app in the background
    // (ListenPlayback.wakeAfter).
    Function("wakeAfter") { id: Int, ms: Double ->
      onMain { ListenPlayback.wakeAfter(id, ms) }
    }

    Function("cancelWake") { id: Int ->
      onMain { ListenPlayback.cancelWake(id) }
    }

    // `id` is "" when nothing is playing (src/ListenAudioModule.ts reads it as null).
    Function("position") {
      ListenPlayback.position()
    }
  }
}
