// The Listen player's iPhone side: the calls and events of
// src/ListenAudio.types.ts over ListenPlayer (ListenPlayer.swift), which
// does all its work on the main thread. Calls that return nothing are
// handed to the main queue and return at once; `position` is read from the
// last snapshot, so the highlight's frame loop never waits on the player.
import ExpoModulesCore

struct ListenClipRecord: Record {
  @Field var id: String = ""
  @Field var uri: String = ""
  @Field var title: String = ""
  @Field var artist: String = ""
  @Field var sectionStart: Double = 0
  @Field var sectionTotal: Double = 0
}

struct ListenStartOptions: Record {
  @Field var rate: Double = 1
  @Field var muted: Bool = false
  @Field var artworkUri: String?
  @Field var canPrevious: Bool = true
  @Field var canNext: Bool = true
}

struct ListenNowPlayingRecord: Record {
  @Field var id: String = ""
  @Field var sectionStart: Double = 0
  @Field var sectionTotal: Double = 0
  @Field var canPrevious: Bool = true
  @Field var canNext: Bool = true
  @Field var artworkUri: String?
}

public class ListenAudioModule: Module {
  private let player = ListenPlayer()
  // setTimer's timers (src/ListenAudioModule.ts), by id, on the main queue.
  private var wakes: [Int: DispatchWorkItem] = [:]

  public func definition() -> ModuleDefinition {
    Name("ListenAudio")

    Events("onClip", "onState", "onPosition", "onRemote", "onInterruption", "onRoute", "onError", "onWake")

    OnCreate {
      self.player.emit = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    OnDestroy {
      let player = self.player
      DispatchQueue.main.async {
        player.stop()
        self.wakes.values.forEach { $0.cancel() }
        self.wakes.removeAll()
      }
    }

    AsyncFunction("start") { (clips: [ListenClipRecord], offset: Double, options: ListenStartOptions) throws -> [String: Any] in
      return try self.player.start(clips: clips, offset: offset, options: options)
    }.runOnQueue(.main)

    Function("append") { (clip: ListenClipRecord) in
      DispatchQueue.main.async {
        self.player.append(clip)
      }
    }

    Function("play") {
      DispatchQueue.main.async {
        self.player.play()
      }
    }

    Function("pause") {
      DispatchQueue.main.async {
        self.player.pause()
      }
    }

    Function("stop") {
      DispatchQueue.main.async {
        self.player.stop()
      }
    }

    AsyncFunction("seek") { (seconds: Double, promise: Promise) in
      self.player.seek(seconds) {
        promise.resolve(nil)
      }
    }.runOnQueue(.main)

    Function("setRate") { (rate: Double) in
      DispatchQueue.main.async {
        self.player.setRate(rate)
      }
    }

    Function("setMuted") { (muted: Bool) in
      DispatchQueue.main.async {
        self.player.setMuted(muted)
      }
    }

    Function("updateNowPlaying") { (info: ListenNowPlayingRecord) in
      DispatchQueue.main.async {
        self.player.updateNowPlaying(info)
      }
    }

    // The engine's timers (A2, A9), as on Android, where JavaScript's own
    // are held back in the background; here they would run anyway while
    // Listen plays, but one clock for both keeps them the same.
    Function("wakeAfter") { (id: Int, ms: Double) in
      DispatchQueue.main.async {
        let item = DispatchWorkItem { [weak self] in
          guard let self = self, self.wakes.removeValue(forKey: id) != nil else { return }
          self.sendEvent("onWake", ["id": id])
        }
        self.wakes[id] = item
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, ms) / 1000, execute: item)
      }
    }

    Function("cancelWake") { (id: Int) in
      DispatchQueue.main.async {
        self.wakes.removeValue(forKey: id)?.cancel()
      }
    }

    // `id` is "" when nothing is playing (src/ListenAudioModule.ts reads it as null).
    Function("position") { () -> [String: Any] in
      return self.player.position()
    }
  }
}
