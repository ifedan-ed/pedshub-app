// Listen on iPhone: a queue of clip files in an AVQueuePlayer (which goes
// from one to the next by itself, gaplessly, with JavaScript asleep in the
// background), the audio session, the lock screen's Now Playing and its
// remote commands (headphones, the car, CarPlay's Now Playing, Control
// Center). Everything here runs on the main thread.
//
// What it does by itself (docs/limits.md, "App"):
// - Background: the `.playback` category with `UIBackgroundModes: audio`
//   (app.json), mode `.spokenAudio`. It plays with the silent switch on, as
//   podcasts do (A17). The session stays active while paused (so the lock
//   screen keeps its controls) and is let go, telling other apps, on stop.
// - A call, Siri or another app's audio pauses it; it resumes when the
//   system says it should (`.shouldResume`) and it was playing (A16). A
//   start during one (the next piece, a retry) is not refused: iOS will not
//   activate the session then, so the clips wait, paused, and play when it
//   ends the same way.
// - A seek on a clip still opening (status not .readyToPlay: a second
//   ±10 s tap, a sentence tapped just after a start) is kept and done once
//   it opens. AVFoundation raises an exception Swift cannot catch for a
//   seek with a completion handler before then.
// - Headphones unplugged or Bluetooth gone pause it (A15), never on to the
//   loudspeaker.
// - Position events four times a second while playing (POSITION_INTERVAL).
// - The lock screen's position and length are the section's: the clip's
//   start in its section plus the time into the clip, over the section's
//   length, both from the engine (src/lib/listen/engine.ts).
// - The lock screen's ±10 s skips (SKIP_INTERVAL) and its scrubber, and the
//   headphones' and car's next and previous, are the engine's to carry out
//   (sections and pieces are JavaScript's): they are only passed on. Play
//   and pause are done here at once and passed on too. Hold-to-scan
//   (seekForward/seekBackward) is off.
import AVFoundation
import MediaPlayer
import UIKit

final class ListenPlayer: NSObject {
  /** Four times a second. */
  private static let POSITION_INTERVAL = 0.25
  /** The lock screen's skip buttons (the engine's SKIP_SECONDS). */
  private static let SKIP_INTERVAL: NSNumber = 10

  var emit: ((String, [String: Any?]) -> Void)?

  private var player: AVQueuePlayer?
  private var clipsByItem: [ObjectIdentifier: ListenClipRecord] = [:]
  private var current: ListenClipRecord?
  private var active = false
  private var rate: Float = 1
  private var muted = false
  private var nowPlaying: ListenNowPlayingRecord?
  private var canNext = true
  private var canPrevious = true
  private var artwork: MPMediaItemArtwork?
  private var artworkUri: String?
  private var pendingOffset: Double?
  private var queueEnded = false
  // Whether the listener means it to play: not changed by an interruption,
  // so the end of one knows whether to resume.
  private var intendsToPlay = false
  private var lastPlaying: Bool?
  // Between an interruption's .began and its .ended (a call, Siri).
  private var interrupted = false

  private var timeObserver: Any?
  private var observations: [NSKeyValueObservation] = []
  private var itemObservations: [ObjectIdentifier: NSKeyValueObservation] = [:]
  private var commandTargets: [(MPRemoteCommand, Any)] = []
  private var sessionObserversAdded = false

  // What `position` answers from any thread, kept up to date on the main one.
  private let lock = NSLock()
  private var snapshot: (id: String, time: Double, duration: Double, playing: Bool, at: CFTimeInterval, rate: Double) =
    ("", 0, 0, false, 0, 1)

  // MARK: the calls

  func start(clips: [ListenClipRecord], offset: Double, options: ListenStartOptions) throws -> [String: Any] {
    teardownPlayer()
    addSessionObservers()
    // During a call iOS refuses to activate a .playback session that does
    // not mix (insufficient priority). That is not the clip failing: the
    // queue is made, paused, and the interruption's end plays it
    // (interrupted(_:), .shouldResume); JavaScript shows it paused.
    var held = false
    do {
      try activateSession()
    } catch {
      guard interrupted || ListenPlayer.refusedForInterruption(error) else { throw error }
      held = true
    }
    rate = Float(max(0.5, min(3, options.rate)))
    muted = options.muted
    canNext = options.canNext
    canPrevious = options.canPrevious
    loadArtwork(options.artworkUri)
    nowPlaying = nil
    queueEnded = false
    lastPlaying = nil
    active = true

    let queue = AVQueuePlayer()
    // Local files: no network to wait on, so no waiting to "minimise stalls".
    queue.automaticallyWaitsToMinimizeStalling = false
    queue.actionAtItemEnd = .advance
    queue.isMuted = muted
    queue.defaultRate = rate
    player = queue
    current = clips.first
    for clip in clips {
      enqueue(clip)
    }
    observe(queue)
    if offset > 0, let first = queue.items().first {
      pendingOffset = offset
      first.seek(to: CMTime(seconds: offset, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero, completionHandler: nil)
    }
    enableCommands()
    intendsToPlay = true
    if !held {
      queue.playImmediately(atRate: rate)
    }
    updateSnapshot()
    updateNowPlayingInfo()
    return ["playing": !held]
  }

  private static func refusedForInterruption(_ error: Error) -> Bool {
    let code = (error as NSError).code
    return code == AVAudioSession.ErrorCode.insufficientPriority.rawValue
      || code == AVAudioSession.ErrorCode.cannotInterruptOthers.rawValue
  }

  func append(_ clip: ListenClipRecord) {
    guard active, let queue = player else { return }
    let wasEmpty = queue.currentItem == nil
    enqueue(clip)
    if wasEmpty {
      // The queue ran out before this came: it plays now. The currentItem
      // observer tells JavaScript, as for any next clip.
      queueEnded = false
      if intendsToPlay {
        queue.playImmediately(atRate: rate)
      }
    }
  }

  func play() {
    guard let queue = player, queue.currentItem != nil else { return }
    try? AVAudioSession.sharedInstance().setActive(true)
    intendsToPlay = true
    queue.playImmediately(atRate: rate)
    updateNowPlayingInfo()
  }

  func pause() {
    intendsToPlay = false
    player?.pause()
    updateSnapshot()
    updateNowPlayingInfo()
  }

  func stop() {
    active = false
    intendsToPlay = false
    teardownPlayer()
    disableCommands()
    removeSessionObservers()
    current = nil
    nowPlaying = nil
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    lock.lock()
    snapshot = ("", 0, 0, false, CACurrentMediaTime(), Double(rate))
    lock.unlock()
  }

  func seek(_ seconds: Double, done: @escaping () -> Void) {
    guard let queue = player, let item = queue.currentItem else {
      done()
      return
    }
    let target = max(0, seconds)
    if item.status != .readyToPlay {
      // Not open yet: AVPlayer's seek with a completion handler would raise
      // (NSInvalidArgumentException, which ends the app). Kept, and done by
      // itemStatusChanged once the item is ready, as a start's offset is.
      pendingOffset = target
      updateSnapshot()
      updateNowPlayingInfo()
      done()
      return
    }
    pendingOffset = nil
    queue.seek(to: CMTime(seconds: target, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
      DispatchQueue.main.async {
        self?.updateSnapshot()
        self?.updateNowPlayingInfo()
        self?.tellPosition()
        done()
      }
    }
  }

  func setRate(_ value: Double) {
    rate = Float(max(0.5, min(3, value)))
    guard let queue = player else { return }
    queue.defaultRate = rate
    if queue.rate > 0 {
      queue.rate = rate
    }
    updateSnapshot()
    updateNowPlayingInfo()
  }

  func setMuted(_ value: Bool) {
    muted = value
    player?.isMuted = value
  }

  func updateNowPlaying(_ info: ListenNowPlayingRecord) {
    nowPlaying = info
    // The icon read since the start, if it was not there then.
    if let uri = info.artworkUri {
      loadArtwork(uri)
    }
    canNext = info.canNext
    canPrevious = info.canPrevious
    MPRemoteCommandCenter.shared().nextTrackCommand.isEnabled = active && canNext
    MPRemoteCommandCenter.shared().previousTrackCommand.isEnabled = active && canPrevious
    updateNowPlayingInfo()
  }

  func position() -> [String: Any] {
    lock.lock()
    let s = snapshot
    lock.unlock()
    var time = s.time
    if s.playing {
      // Between the player's own reports, where the voice must have got to.
      time += (CACurrentMediaTime() - s.at) * s.rate
      if s.duration > 0 {
        time = min(time, s.duration)
      }
    }
    return ["id": s.id, "time": time, "duration": s.duration, "playing": s.playing]
  }

  // MARK: the queue

  private func enqueue(_ clip: ListenClipRecord) {
    guard let queue = player else { return }
    let url = URL(string: clip.uri) ?? URL(fileURLWithPath: clip.uri)
    let item = AVPlayerItem(asset: AVURLAsset(url: url))
    // The speech algorithm: the pitch kept at every speed (0.75× to 2×).
    item.audioTimePitchAlgorithm = .timeDomain
    let key = ObjectIdentifier(item)
    clipsByItem[key] = clip
    itemObservations[key] = item.observe(\.status, options: [.new]) { [weak self] observed, _ in
      DispatchQueue.main.async {
        self?.itemStatusChanged(observed)
      }
    }
    NotificationCenter.default.addObserver(self, selector: #selector(itemEnded(_:)), name: .AVPlayerItemDidPlayToEndTime, object: item)
    NotificationCenter.default.addObserver(self, selector: #selector(itemFailed(_:)), name: .AVPlayerItemFailedToPlayToEndTime, object: item)
    queue.insert(item, after: nil)
  }

  private func clip(of item: AVPlayerItem?) -> ListenClipRecord? {
    guard let item = item else { return nil }
    return clipsByItem[ObjectIdentifier(item)]
  }

  private func observe(_ queue: AVQueuePlayer) {
    observations.append(queue.observe(\.currentItem, options: [.new]) { [weak self] observed, _ in
      DispatchQueue.main.async {
        self?.currentItemChanged(observed.currentItem)
      }
    })
    observations.append(queue.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
      DispatchQueue.main.async {
        self?.playingChanged()
      }
    })
    timeObserver = queue.addPeriodicTimeObserver(
      forInterval: CMTime(seconds: ListenPlayer.POSITION_INTERVAL, preferredTimescale: 600), queue: .main
    ) { [weak self] _ in
      guard let self = self else { return }
      self.updateSnapshot()
      if self.player?.timeControlStatus == .playing {
        self.tellPosition()
      }
    }
  }

  private func currentItemChanged(_ item: AVPlayerItem?) {
    guard active else { return }
    let previous = current?.id
    if let next = clip(of: item) {
      if next.id == current?.id { return }
      current = next
      pendingOffset = nil
      emit?("onClip", ["id": next.id, "previousId": previous])
      updateSnapshot()
      updateNowPlayingInfo()
    } else if item == nil {
      // The queue ran out: JavaScript plays on, or says the article is done.
      queueEnded = true
      current = nil
      emit?("onClip", ["id": nil, "previousId": previous])
      updateSnapshot()
    }
  }

  private func playingChanged() {
    guard active, let queue = player else { return }
    // The end of the queue stops the player too; that is onClip's to say.
    if queue.currentItem == nil || queueEnded { return }
    let playing = queue.timeControlStatus != .paused
    let buffering = queue.timeControlStatus == .waitingToPlayAtSpecifiedRate
    updateSnapshot()
    updateNowPlayingInfo()
    if lastPlaying == playing && !buffering { return }
    lastPlaying = playing
    emit?("onState", ["playing": playing, "buffering": buffering])
  }

  private func itemStatusChanged(_ item: AVPlayerItem) {
    guard active else { return }
    if item.status == .failed {
      emit?("onError", ["id": clip(of: item)?.id, "message": item.error?.localizedDescription ?? "The clip could not be played"])
      return
    }
    if item.status == .readyToPlay, item == player?.currentItem, let offset = pendingOffset {
      // A seek asked for before the file was open: made sure of now.
      pendingOffset = nil
      if abs(item.currentTime().seconds - offset) > 0.25 {
        item.seek(to: CMTime(seconds: offset, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero, completionHandler: nil)
      }
    }
    if item == player?.currentItem {
      updateSnapshot()
      tellPosition()
      updateNowPlayingInfo()
    }
  }

  @objc private func itemEnded(_ note: Notification) {
    DispatchQueue.main.async {
      guard let item = note.object as? AVPlayerItem, let queue = self.player else { return }
      if queue.items().last == item || queue.items().isEmpty {
        self.queueEnded = true
      }
    }
  }

  @objc private func itemFailed(_ note: Notification) {
    DispatchQueue.main.async {
      guard self.active, let item = note.object as? AVPlayerItem else { return }
      let error = note.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
      self.emit?("onError", ["id": self.clip(of: item)?.id, "message": error?.localizedDescription ?? "The clip stopped"])
    }
  }

  private func tellPosition() {
    guard let id = current?.id, let item = player?.currentItem else { return }
    let duration = item.duration.seconds
    emit?("onPosition", ["id": id, "time": max(0, item.currentTime().seconds), "duration": duration.isFinite ? duration : 0])
  }

  private func updateSnapshot() {
    let item = player?.currentItem
    var time = item.map { max(0, $0.currentTime().seconds) } ?? 0
    // A seek waiting for the clip to open: the voice will be there.
    if let offset = pendingOffset, let item = item, item.status != .readyToPlay {
      time = offset
    }
    let duration = item.map { $0.duration.seconds } ?? 0
    let playing = player?.timeControlStatus == .playing && item != nil
    lock.lock()
    snapshot = (current?.id ?? "", time.isFinite ? time : 0, duration.isFinite ? duration : 0, playing, CACurrentMediaTime(), Double(player?.rate ?? 0))
    lock.unlock()
  }

  private func teardownPlayer() {
    if let observer = timeObserver {
      player?.removeTimeObserver(observer)
    }
    timeObserver = nil
    observations.forEach { $0.invalidate() }
    observations.removeAll()
    itemObservations.values.forEach { $0.invalidate() }
    itemObservations.removeAll()
    NotificationCenter.default.removeObserver(self, name: .AVPlayerItemDidPlayToEndTime, object: nil)
    NotificationCenter.default.removeObserver(self, name: .AVPlayerItemFailedToPlayToEndTime, object: nil)
    player?.pause()
    player?.removeAllItems()
    player = nil
    clipsByItem.removeAll()
    pendingOffset = nil
  }

  // MARK: the audio session

  private func activateSession() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .spokenAudio, options: [])
    try session.setActive(true)
  }

  private func addSessionObservers() {
    guard !sessionObserversAdded else { return }
    sessionObserversAdded = true
    let center = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    center.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: session)
    center.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: session)
    center.addObserver(self, selector: #selector(servicesReset(_:)), name: AVAudioSession.mediaServicesWereResetNotification, object: session)
  }

  private func removeSessionObservers() {
    guard sessionObserversAdded else { return }
    sessionObserversAdded = false
    let center = NotificationCenter.default
    center.removeObserver(self, name: AVAudioSession.interruptionNotification, object: nil)
    center.removeObserver(self, name: AVAudioSession.routeChangeNotification, object: nil)
    center.removeObserver(self, name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
  }

  @objc private func interrupted(_ note: Notification) {
    guard let info = note.userInfo,
      let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
      let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
    let optionsRaw = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
    DispatchQueue.main.async {
      self.interrupted = type == .began
      guard self.active else { return }
      switch type {
      case .began:
        self.player?.pause()
        self.updateSnapshot()
        self.updateNowPlayingInfo()
        self.emit?("onInterruption", ["phase": "began", "resumed": false])
      case .ended:
        var resumed = false
        if AVAudioSession.InterruptionOptions(rawValue: optionsRaw).contains(.shouldResume) && self.intendsToPlay
          && self.player?.currentItem != nil {
          try? AVAudioSession.sharedInstance().setActive(true)
          self.player?.playImmediately(atRate: self.rate)
          resumed = true
        }
        self.emit?("onInterruption", ["phase": "ended", "resumed": resumed])
      @unknown default:
        break
      }
    }
  }

  @objc private func routeChanged(_ note: Notification) {
    guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
      let reason = AVAudioSession.RouteChangeReason(rawValue: raw),
      reason == .oldDeviceUnavailable else { return }
    DispatchQueue.main.async {
      guard self.active else { return }
      self.pause()
      self.emit?("onRoute", ["reason": "unplugged"])
    }
  }

  @objc private func servicesReset(_ note: Notification) {
    DispatchQueue.main.async {
      guard self.active else { return }
      // The system's media services restarted: the player is gone with them.
      // JavaScript shows the error, and Try again starts afresh.
      let id = self.current?.id
      self.teardownPlayer()
      self.emit?("onError", ["id": id, "message": "Media services were reset"])
    }
  }

  // MARK: the lock screen

  private func loadArtwork(_ uri: String?) {
    guard uri != artworkUri else { return }
    artworkUri = uri
    artwork = nil
    guard let uri = uri else { return }
    let path = URL(string: uri)?.path ?? uri
    if let image = UIImage(contentsOfFile: path) {
      artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }
  }

  private func updateNowPlayingInfo() {
    guard active, let clip = current else { return }
    let item = player?.currentItem
    let inClip = item.map { max(0, $0.currentTime().seconds) } ?? 0
    let mine = nowPlaying?.id == clip.id ? nowPlaying : nil
    let start = mine?.sectionStart ?? clip.sectionStart
    let elapsed = start + (inClip.isFinite ? inClip : 0)
    let total = max(mine?.sectionTotal ?? clip.sectionTotal, elapsed)
    let playing = player?.timeControlStatus != .paused && item != nil
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: clip.title,
      MPMediaItemPropertyArtist: clip.artist,
      MPMediaItemPropertyAlbumTitle: clip.artist,
      MPMediaItemPropertyPlaybackDuration: total,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed,
      MPNowPlayingInfoPropertyPlaybackRate: playing ? Double(rate) : 0.0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: Double(rate),
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    if let artwork = artwork {
      info[MPMediaItemPropertyArtwork] = artwork
    }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private func enableCommands() {
    disableCommands()
    let center = MPRemoteCommandCenter.shared()
    add(center.playCommand) { [weak self] _ in
      self?.play()
      self?.emit?("onRemote", ["command": "play"])
      return .success
    }
    add(center.pauseCommand) { [weak self] _ in
      self?.pause()
      self?.emit?("onRemote", ["command": "pause"])
      return .success
    }
    add(center.togglePlayPauseCommand) { [weak self] _ in
      guard let self = self else { return .commandFailed }
      if self.player?.timeControlStatus != .paused && self.player?.currentItem != nil {
        self.pause()
      } else {
        self.play()
      }
      self.emit?("onRemote", ["command": "toggle"])
      return .success
    }
    add(center.nextTrackCommand) { [weak self] _ in
      self?.emit?("onRemote", ["command": "next"])
      return .success
    }
    add(center.previousTrackCommand) { [weak self] _ in
      self?.emit?("onRemote", ["command": "previous"])
      return .success
    }
    center.skipForwardCommand.preferredIntervals = [ListenPlayer.SKIP_INTERVAL]
    center.skipBackwardCommand.preferredIntervals = [ListenPlayer.SKIP_INTERVAL]
    add(center.skipForwardCommand) { [weak self] event in
      let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
      self?.emit?("onRemote", ["command": "skipForward", "seconds": interval])
      return .success
    }
    add(center.skipBackwardCommand) { [weak self] event in
      let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
      self?.emit?("onRemote", ["command": "skipBackward", "seconds": interval])
      return .success
    }
    add(center.changePlaybackPositionCommand) { [weak self] event in
      guard let position = (event as? MPChangePlaybackPositionCommandEvent)?.positionTime else { return .commandFailed }
      self?.emit?("onRemote", ["command": "seekTo", "seconds": position])
      return .success
    }
    center.nextTrackCommand.isEnabled = canNext
    center.previousTrackCommand.isEnabled = canPrevious
    center.seekForwardCommand.isEnabled = false
    center.seekBackwardCommand.isEnabled = false
  }

  private func add(_ command: MPRemoteCommand, _ handler: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus) {
    command.isEnabled = true
    let token = command.addTarget { event in
      // MediaPlayer calls on the main thread; made sure of.
      if Thread.isMainThread {
        return handler(event)
      }
      return DispatchQueue.main.sync { handler(event) }
    }
    commandTargets.append((command, token))
  }

  private func disableCommands() {
    for (command, token) in commandTargets {
      command.removeTarget(token)
      command.isEnabled = false
    }
    commandTargets.removeAll()
  }
}
