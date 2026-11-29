// The Listen player in the app's web build (and its Playwright tests): one
// <audio> element, as the website has it (frontend/src/components/listen/
// listenAudio.js), with the queue the phones keep natively kept here in JS:
// the next clip is played when one ends. The lock screen and headphone
// buttons are the browser's Media Session API.
//
// One element, made on first use and kept, because of iOS Safari: it lets an
// element play from code only after a tap has played that same element, so
// the Listen button's press calls unlock() before anything is fetched, and
// every clip after plays on the element that tap unlocked.
import type { ListenAudioApi, ListenAudioEvents, ListenClip, NowPlaying, StartOptions } from "./ListenAudio.types";

/** A sixth of a second of silence (the website's SILENT_MP3, listenPlan.js). */
const SILENT_MP3 = "data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjcuMTAyAAAAAAAAAAAAAAD/83DAAAAAAAAAAAAASW5mbwAAAA8AAAAIAAAD+gBHR0dHR0dHR0dHR0diYmJiYmJiYmJiYmJ8fHx8fHx8fHx8fHx8lpaWlpaWlpaWlpaWsbGxsbGxsbGxsbGxscvLy8vLy8vLy8vLy+Xl5eXl5eXl5eXl5eX///////////////8AAAAATGF2YzYxLjE5AAAAAAAAAAAAAAAAJALUAAAAAAAAA/rLK5WzAAAAAAAAAAAAAAAAAP/zQMQAAAADSAAAAABMQU1FMy4xMDBVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxFsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80DEpAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsSjAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV";

/** How often the position is told while playing: four times a second. */
const POSITION_MS = 250;

type Listeners = { [E in keyof ListenAudioEvents]?: Set<ListenAudioEvents[E]> };
const listeners: Listeners = {};

function emit<E extends keyof ListenAudioEvents>(event: E, payload: Parameters<ListenAudioEvents[E]>[0]) {
  listeners[event]?.forEach((fn) => {
    try { (fn as (p: typeof payload) => void)(payload); } catch { /* a listener's own problem */ }
  });
}

let element: HTMLAudioElement | null = null;
let current: ListenClip | null = null;
let lastId: string | null = null;
let queue: ListenClip[] = [];
// Started and not stopped: an append to an empty queue plays at once.
let active = false;
// While a new clip is being put on the element, its pause and load events are not the listener's.
let switching = false;
let pendingOffset: number | null = null;
let rate = 1;
let muted = false;
let nowPlaying: NowPlaying | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

const finite = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

function tellPosition() {
  const el = element;
  if (!el || !current) return;
  emit("onPosition", { id: current.id, time: el.currentTime || 0, duration: finite(el.duration) });
  positionState();
}

function startTicker() {
  if (ticker) return;
  ticker = setInterval(tellPosition, POSITION_MS);
}

function stopTicker() {
  if (ticker) clearInterval(ticker);
  ticker = null;
}

function session(): MediaSession | null {
  return typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;
}

function positionState() {
  const s = session();
  const el = element;
  if (!s?.setPositionState || !el || !current || !nowPlaying || !(nowPlaying.sectionTotal > 0)) return;
  try {
    const position = Math.min(nowPlaying.sectionStart + (el.currentTime || 0), nowPlaying.sectionTotal);
    s.setPositionState({ duration: nowPlaying.sectionTotal, playbackRate: rate, position: Math.max(0, position) });
  } catch { /* an old engine */ }
}

function metadata(clip: ListenClip | null) {
  const s = session();
  if (!s) return;
  try {
    s.metadata = clip && typeof MediaMetadata !== "undefined" ? new MediaMetadata({ title: clip.title, artist: clip.artist, album: clip.artist }) : null;
  } catch { /* not known here */ }
}

function handlers(on: boolean) {
  const s = session();
  if (!s) return;
  const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try { s.setActionHandler(action, handler); } catch { /* not known here */ }
  };
  if (!on) {
    (["play", "pause", "previoustrack", "nexttrack", "seekbackward", "seekforward", "seekto"] as MediaSessionAction[]).forEach((a) => set(a, null));
    return;
  }
  // Played here only with a clip on: at the end (or after an error) the
  // element still holds the last clip, which would play again; there the
  // engine decides (from the top, or Try again), as on the phones.
  set("play", () => { if (current) element?.play().catch(() => {}); emit("onRemote", { command: "play" }); });
  set("pause", () => { element?.pause(); emit("onRemote", { command: "pause" }); });
  set("previoustrack", () => emit("onRemote", { command: "previous" }));
  set("nexttrack", () => emit("onRemote", { command: "next" }));
  set("seekbackward", (d) => emit("onRemote", { command: "skipBackward", seconds: d?.seekOffset || 10 }));
  set("seekforward", (d) => emit("onRemote", { command: "skipForward", seconds: d?.seekOffset || 10 }));
  set("seekto", (d) => { if (Number.isFinite(d?.seekTime)) emit("onRemote", { command: "seekTo", seconds: d.seekTime as number }); });
}

function audio(): HTMLAudioElement | null {
  if (!element && typeof Audio !== "undefined") {
    const el = new Audio();
    el.preload = "auto";
    // Inline on iPhone rather than a full-screen player.
    el.setAttribute("playsinline", "");
    el.addEventListener("ended", () => {
      if (!current) return;
      const previous = current.id;
      const next = queue.shift();
      if (next) {
        put(next, 0).catch(() => {});
        emit("onClip", { id: next.id, previousId: previous });
      } else {
        lastId = previous;
        current = null;
        stopTicker();
        emit("onClip", { id: null, previousId: previous });
      }
    });
    el.addEventListener("playing", () => {
      if (!current) return;
      emit("onState", { playing: true, buffering: false });
      startTicker();
    });
    el.addEventListener("waiting", () => { if (current) emit("onState", { playing: true, buffering: true }); });
    el.addEventListener("pause", () => {
      // The end of a clip pauses the element too; that is "ended", not a pause.
      if (!current || switching || el.ended) return;
      stopTicker();
      tellPosition();
      emit("onState", { playing: false, buffering: false });
    });
    const measured = () => {
      if (!current || String(el.src).startsWith("data:")) return;
      if (pendingOffset != null) {
        try { el.currentTime = pendingOffset; } catch { /* not seekable yet */ }
        pendingOffset = null;
      }
      tellPosition();
    };
    el.addEventListener("loadedmetadata", measured);
    el.addEventListener("durationchange", measured);
    el.addEventListener("seeked", () => tellPosition());
    el.addEventListener("error", () => {
      if (!current || switching || String(el.src).startsWith("data:")) return;
      emit("onError", { id: current.id, message: el.error?.message || "The clip could not be played" });
    });
    element = el;
  }
  return element;
}

/** Puts a clip on the element and plays it from `offset` seconds. */
async function put(clip: ListenClip, offset: number) {
  const el = audio();
  if (!el) throw new Error("No audio here");
  switching = true;
  current = clip;
  try {
    el.src = clip.uri;
    el.defaultPlaybackRate = rate;
    el.playbackRate = rate;
    el.muted = muted;
    pendingOffset = offset > 0 ? offset : null;
    if (offset > 0) { try { el.currentTime = offset; } catch { /* before metadata: done on load */ } }
    metadata(clip);
  } finally {
    switching = false;
  }
  await el.play();
}

const ListenAudio: ListenAudioApi = {
  async start(clips: ListenClip[], offset: number, o: StartOptions) {
    rate = o.rate;
    muted = o.muted;
    active = true;
    queue = clips.slice(1);
    nowPlaying = clips[0] ? { id: clips[0].id, sectionStart: clips[0].sectionStart, sectionTotal: clips[0].sectionTotal, canPrevious: o.canPrevious, canNext: o.canNext } : null;
    handlers(true);
    if (!clips[0]) return { playing: false };
    try {
      await put(clips[0], offset);
      return { playing: true };
    } catch (error) {
      // A browser refusing to play without a tap is not a failure: paused.
      if ((error as Error)?.name === "NotAllowedError") return { playing: false };
      // Another start, or stop, took the element meanwhile.
      if ((error as Error)?.name === "AbortError") return { playing: false };
      throw error;
    }
  },
  append(clip: ListenClip) {
    if (current) { queue.push(clip); return; }
    if (!active) return;
    // The queue ran out before this came: it plays now.
    const previous = lastId;
    put(clip, 0).catch(() => {});
    emit("onClip", { id: clip.id, previousId: previous });
  },
  play() { audio()?.play().catch(() => {}); },
  pause() { audio()?.pause(); },
  stop() {
    active = false;
    current = null;
    lastId = null;
    queue = [];
    nowPlaying = null;
    stopTicker();
    const el = element;
    if (el) {
      switching = true;
      el.pause();
      el.removeAttribute("src");
      try { el.load(); } catch { /* jsdom */ }
      switching = false;
    }
    handlers(false);
    metadata(null);
  },
  async seek(seconds: number) {
    const el = audio();
    if (!el) return;
    try { el.currentTime = Math.max(0, seconds); } catch { pendingOffset = seconds; }
    tellPosition();
  },
  setRate(next: number) {
    rate = next;
    const el = element;
    if (el) { el.defaultPlaybackRate = next; el.playbackRate = next; }
    positionState();
  },
  setMuted(next: boolean) {
    muted = next;
    if (element) element.muted = next;
  },
  updateNowPlaying(p: NowPlaying) {
    nowPlaying = p;
    positionState();
  },
  position() {
    const el = element;
    if (!el || !current) return { id: null, time: 0, duration: 0, playing: false };
    return { id: current.id, time: pendingOffset ?? (el.currentTime || 0), duration: finite(el.duration), playing: !el.paused && !el.ended };
  },
  // A browser keeps its timers going (a hidden tab slows them, which is
  // all these need).
  setTimer(fn: () => void, ms: number) { return setTimeout(fn, ms) as unknown as number; },
  clearTimer(id: number) { clearTimeout(id); },
  unlock() {
    const el = audio();
    if (!el || current) return;
    try {
      el.src = SILENT_MP3;
      el.play().catch(() => {});
    } catch { /* nothing to unlock */ }
  },
  addListener(event, listener) {
    const set = (listeners[event] ||= new Set() as never) as Set<typeof listener>;
    set.add(listener);
    return { remove: () => { set.delete(listener); } };
  },
};

export default ListenAudio;
