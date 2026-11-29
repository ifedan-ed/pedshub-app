// The Listen player's native side (modules/listen-audio): the same calls and
// events on iPhone (AVQueuePlayer, the lock screen's Now Playing and remote
// commands), Android (Media3 ExoPlayer in a media session service) and the
// app's web build (one <audio> element, ListenAudioModule.web.ts). The
// engine (src/lib/listen/engine.ts) owns everything about sections and
// pieces; this plays a queue of clips and says what happened.

/** One clip of the queue: a piece of a section, a local file (native) or an object URL (web). */
export type ListenClip = {
  /** `${sectionId}:${piece}`. */
  id: string;
  uri: string;
  /** The section's title, for the lock screen. */
  title: string;
  /** The article's title, for the lock screen. */
  artist: string;
  /** Seconds into the section where this clip starts, so the lock screen's
   * scrubber is the section's, not the piece's. */
  sectionStart: number;
  /** The section's length as known now. */
  sectionTotal: number;
};

export type StartOptions = {
  rate: number;
  muted: boolean;
  /** iPhone: the app's icon as a file, for the lock screen's artwork; null
   * for none (yet). Android draws the app's own launcher icon for it
   * natively, whatever this says. */
  artworkUri: string | null;
  canPrevious: boolean;
  canNext: boolean;
};

export type NowPlaying = {
  id: string;
  sectionStart: number;
  sectionTotal: number;
  canPrevious: boolean;
  canNext: boolean;
  /** As StartOptions': an icon read after the start shows from here on. */
  artworkUri?: string | null;
};

export type RemoteCommand = "play" | "pause" | "toggle" | "next" | "previous" | "skipForward" | "skipBackward" | "seekTo";

export type ListenPosition = { id: string | null; time: number; duration: number; playing: boolean };

export type ListenAudioEvents = {
  /** What is playing changed; `id` null: the queue ran out. */
  onClip(e: { id: string | null; previousId: string | null }): void;
  onState(e: { playing: boolean; buffering: boolean }): void;
  /** Four times a second while playing (every 250 ms), and after a seek. */
  onPosition(e: { id: string; time: number; duration: number }): void;
  /** A lock-screen, headphone, car or Control Center button. `seconds`: the
   * skip's interval, or seekTo's time in the section. Play and pause are
   * already done when this arrives if there was a clip to play (Android:
   * not at the end of the queue or after an error, where the engine
   * decides); the rest are the engine's to do. */
  onRemote(e: { command: RemoteCommand; seconds?: number }): void;
  /** A call, Siri or other media took the audio (paused), or gave it back. */
  onInterruption(e: { phase: "began" | "ended"; resumed: boolean }): void;
  /** Headphones unplugged or Bluetooth gone: paused, never on to the speaker. */
  onRoute(e: { reason: "unplugged" }): void;
  onError(e: { id: string | null; message: string }): void;
};

export type ListenAudioApi = {
  /** Replaces the queue with `clips`, the first from `offset` seconds, and plays. */
  start(clips: ListenClip[], offset: number, options: StartOptions): Promise<{ playing: boolean }>;
  /** The next clip, played straight after the last one queued (gapless). */
  append(clip: ListenClip): void;
  play(): void;
  pause(): void;
  /** The queue cleared, the audio session let go, the lock screen and notification gone. */
  stop(): void;
  /** Within the current clip. */
  seek(seconds: number): Promise<void>;
  setRate(rate: number): void;
  setMuted(muted: boolean): void;
  updateNowPlaying(p: NowPlaying): void;
  /** Where the current clip is, read at once (the highlight's frame loop). */
  position(): ListenPosition;
  /**
   * Calls `fn` once after `ms`, timed by the native side: Android holds
   * JavaScript's own timers back while the app is in the background (React
   * Native's JavaTimerManager pauses with the screen), and Listen's retries
   * (A2, A9) must run with the phone locked. Returns an id for clearTimer.
   * The web build uses setTimeout.
   */
  setTimer(fn: () => void, ms: number): number;
  clearTimer(id: number): void;
  /** Web only: plays a moment of silence inside the tap that starts Listen
   * (iOS Safari lets an element play later only once a tap has played it).
   * Nothing on a phone. */
  unlock(): void;
  addListener<E extends keyof ListenAudioEvents>(event: E, listener: ListenAudioEvents[E]): { remove(): void };
};
