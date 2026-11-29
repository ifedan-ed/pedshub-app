// The service that keeps Listen playing with the screen off or another app
// in front: Media3's MediaSessionService, holding ListenPlayback's session.
// Media3 runs it in the foreground with the media notification while
// playing, and lets it out of the foreground some time after a pause (the
// notification stays). Declared in this module's own AndroidManifest.xml,
// which is merged into the app's: no config plugin.
package expo.modules.listenaudio

import android.content.Intent
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

@OptIn(UnstableApi::class)
class ListenPlaybackService : MediaSessionService() {
  override fun onCreate() {
    super.onCreate()
    val provider = DefaultMediaNotificationProvider.Builder(this).build()
    provider.setSmallIcon(R.drawable.listen_notification)
    setMediaNotificationProvider(provider)
    ListenPlayback.service = this
    ListenPlayback.session?.let { if (!isSessionAdded(it)) addSession(it) }
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = ListenPlayback.session

  /** Swiped away from recent apps: Listen ends (A18). */
  override fun onTaskRemoved(rootIntent: Intent?) {
    ListenPlayback.taskRemoved()
    stopSelf()
  }

  override fun onDestroy() {
    if (ListenPlayback.service === this) ListenPlayback.service = null
    super.onDestroy()
  }
}
