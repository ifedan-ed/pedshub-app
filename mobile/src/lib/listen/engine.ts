// The Listen player's mind: the website's ListenPlayer.jsx state machine
// (frontend/src/components/listen/), framework-free, over a driver that
// plays clips (modules/listen-audio: AVQueuePlayer, Media3, or an <audio>
// element in the web build). The dock (components/listen/ListenDock) reads
// it with useSyncExternalStore; tests/listen-engine.test.cjs runs it with a
// fake driver, API and clock through every case the website's own player
// is tested on, and the app's own.
//
// The article is read a section at a time, each section in pieces: the
// first short, so it starts soon. The seek bar is the section, not the
// piece: its length comes from the section's map (pieces heard at their
// real length, those with timings at theirs, the rest guessed from their
// characters), and dragging it moves the highlight, then plays from the
// release. Skip back and forward cross pieces and sections.
//
// Where the app differs from the website, on purpose:
// - Clips are files handed to a native queue, which goes from one to the
//   next by itself (gapless, and without JavaScript, which a phone may hold
//   back in the background). The engine learns of each new clip from
//   `onClip` and keeps the queue one piece ahead (A5), two while the app is
//   in the background (A6: a phone in the background cannot fetch its way
//   out of a dry queue the way an open tab can).
// - A piece request with no answer at all is asked again once after 2 s
//   (A9) before it is shown as an error, and an error that was the
//   connection is tried again by itself when it comes back (A11). The piece
//   request is safe to repeat: the server finds the clip, or waits for it.
// - The lock screen's, headphones' and car's buttons arrive as `onRemote`;
//   their play and pause are already done natively when there is a clip to
//   play (otherwise, at the end, after an error or during a wait, Play is
//   the engine's: from the top, or the same place again).
// - In the background the seek bar's place is not moved (nothing would
//   draw it, and each move would draw the article screen again): it and the
//   highlight catch up at once on return (A7, foreground()).
// - At the end of the article nothing is lit again, whatever comes later
//   (the app back in front, a late map or timing): report() stops at "done".
//
// Timers (each in docs/limits.md, "App"): PREPARING_MS, WAITING_RETRY_MS,
// PREVIOUS_RESTART_S, SKIP_SECONDS, NO_ANSWER_RETRY_MS. They run on
// `deps.timers`, which the app times natively (ListenAudio.setTimer):
// Android holds JavaScript's own timers back while the app is in the
// background, and the two retries must still happen with the phone locked.
import { api as defaultApi } from "../api";
import * as defaultMaps from "./maps";
import { errorKey, noAnswer, type ListenItem } from "./plan";
import { measuredRate, pieceAt, timeline, type Line, type MapPiece, type SectionMap } from "./readAlong";
import type { ListenAudioApi, ListenClip, RemoteCommand } from "../../../modules/listen-audio/src/ListenAudio.types";

/** How far the skip buttons and the lock screen's skips move (A4). */
export const SKIP_SECONDS = 10;
/** The preparing message waits this long, so a quick piece shows none (A1). */
export const PREPARING_MS = 250;
/** The voice's limit or credit reached (`listen_paused`): asked again this often (A2). */
export const WAITING_RETRY_MS = 30_000;
/** Previous restarts the section once this far into its first piece (A3). */
export const PREVIOUS_RESTART_S = 3;
/** A piece request that got no answer at all is asked again after this, once (A9). */
export const NO_ANSWER_RETRY_MS = 2000;

export type Status = "loading" | "playing" | "paused" | "waiting" | "error" | "done";
export type At = { section: number; piece: number };
export type ReadPosition = {
  section: number; sectionId: string; piece: number; time: number; duration: number; playing: boolean; preview?: boolean;
};

export type EngineState = {
  at: At;
  status: Status;
  /** The copy key of the error shown, or "". */
  problem: string;
  speed: number;
  muted: boolean;
  /** Where the seek bar is: the time into the section, and its length. */
  place: { time: number; total: number };
  /** While the seek bar is held: where the thumb is. */
  dragging: number | null;
  /** Loading or waiting for more than PREPARING_MS. */
  preparing: boolean;
  /** Something has played: a wait is then "the rest is being prepared". */
  played: boolean;
};

type PieceAnswer = {
  index?: number; count: number; title?: string; key: string | null; url: string | null; content_type?: string | null;
  times?: [number, number][] | null; duration?: number | null; timing?: boolean;
};
type TimingAnswer = { times?: [number, number][] | null; duration?: number | null };
type Got = { empty: true } | { empty: false; uri: string; key: string; contentType: string | null; count: number };

type Maps = Pick<typeof defaultMaps, "loadMap" | "mapNow" | "updatePiece" | "subscribe">;
type Timers = { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (t: unknown) => void; now: () => number };

export type EngineDeps = {
  articleId: number;
  articleTitle: string;
  order: ListenItem[];
  startAt?: number;
  speed: number;
  muted?: boolean;
  driver: ListenAudioApi;
  clips: { clipFile(key: string, url: string, contentType?: string | null): Promise<string>; forgetClip(key: string, contentType?: string | null): void };
  api?: { post<T>(path: string, body?: unknown): Promise<T> };
  maps?: Maps;
  /** The clock (tests), or the native one the app hands over (see the top). */
  timers?: Timers;
  /** The app's icon as a file, for the lock screen (null: none). */
  artworkUri?: () => string | null;
  /** Whether the app is in front (A6, and no highlight work in the background). */
  appActive?: () => boolean;
  isOnline?: () => boolean;
  onOnlineChange?: (fn: () => void) => () => void;
  /** A new speed was chosen: kept on the phone (lib/listen/config). */
  onSpeed?: (speed: number) => void;
  /** A new section started (once per section, not per piece), or null at the end. */
  onSection?: (sectionId: string | null) => void;
  /** Where the voice is, for the read-along; null: nothing is being read. */
  onPosition?: (pos: ReadPosition | null) => void;
};

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export function createEngine(deps: EngineDeps) {
  const order = deps.order;
  const driver = deps.driver;
  const api = deps.api || defaultApi;
  const maps = deps.maps || defaultMaps;
  const timers = deps.timers || realTimers;
  const appActive = deps.appActive || (() => true);
  const isOnline = deps.isOnline || (() => true);
  const articleId = deps.articleId;

  let state: EngineState = {
    at: { section: Math.max(0, Math.min(order.length - 1, deps.startAt || 0)), piece: 0 },
    status: "loading",
    problem: "",
    speed: deps.speed,
    muted: !!deps.muted,
    place: { time: 0, total: 0 },
    dragging: null,
    preparing: false,
    played: false,
  };
  const listeners = new Set<() => void>();

  const counts: Record<string, number> = {};
  const fetched = new Map<string, Promise<Got>>();
  // The length of each piece heard, `${section}:${piece}` → seconds, and the
  // speaking rate they showed, to guess the length of those not yet heard.
  const heard: Record<string, number> = {};
  let rate: number | null = null;
  let turn = 0;
  // Whether the driver is playing (or holding, paused) one of our clips.
  let live = false;
  let currentClipId: string | null = null;
  // Clips handed to the driver after the current one, in order.
  let queued: string[] = [];
  // The turn whose queue is being filled now, if any: a new turn (a jump)
  // fills its own at once rather than waiting on an old request.
  let extendingTurn = -1;
  let extendAgain = false;
  let shownSection: number | null = null;
  // Where in its piece the clip being loaded is to start: until it plays,
  // that is where the voice is, as far as the read-along is told.
  let aimedAt = 0;
  let offlineError = false;
  let waitingTimer: unknown = null;
  let preparingTimer: unknown = null;
  let lastTotal = -1;
  let destroyed = false;
  const subscriptions: { remove(): void }[] = [];

  // ── state ──────────────────────────────────────────────────────────────────

  function set(patch: Partial<EngineState>) {
    const next = { ...state, ...patch };
    const statusChanged = patch.status !== undefined && patch.status !== state.status;
    state = next;
    if (statusChanged) statusEffects();
    listeners.forEach((fn) => { try { fn(); } catch { /* the listener's own */ } });
  }

  // The preparing message after PREPARING_MS of loading or waiting (the
  // website's useDelayedFlag); the half-minute retry while waiting.
  function statusEffects() {
    const slow = state.status === "loading" || state.status === "waiting";
    if (slow && preparingTimer == null && !state.preparing) {
      preparingTimer = timers.setTimeout(() => { preparingTimer = null; set({ preparing: true }); }, PREPARING_MS);
    } else if (!slow) {
      if (preparingTimer != null) { timers.clearTimeout(preparingTimer); preparingTimer = null; }
      if (state.preparing) state = { ...state, preparing: false };
    }
    if (waitingTimer != null) { timers.clearTimeout(waitingTimer); waitingTimer = null; }
    if (state.status === "waiting") {
      waitingTimer = timers.setTimeout(() => { waitingTimer = null; if (state.status === "waiting") play(state.at); }, WAITING_RETRY_MS);
    }
  }

  const sectionId = (index: number) => order[index]?.id;
  const idOf = (at: At) => `${sectionId(at.section)}:${at.piece}`;
  function positionOf(id: string): At | null {
    const cut = id.lastIndexOf(":");
    if (cut < 0) return null;
    const section = order.findIndex((item) => item.id === id.slice(0, cut));
    const piece = Number(id.slice(cut + 1));
    return section >= 0 && Number.isInteger(piece) ? { section, piece } : null;
  }

  /** The section's pieces on a time line, from its map and what was heard. */
  function lineOf(sectionIndex: number): Line {
    const id = sectionId(sectionIndex);
    const map: SectionMap | null = maps.mapNow(articleId, id);
    const known: Record<number, number> = {};
    Object.entries(heard).forEach(([key, seconds]) => {
      const cut = key.lastIndexOf(":");
      if (key.slice(0, cut) === id) known[Number(key.slice(cut + 1))] = seconds;
    });
    if (map?.pieces?.length) return timeline(map.pieces, known, rate || undefined);
    // No map: only what has been heard, which is enough for the piece playing.
    const count = counts[id] || 1;
    const lengths = Array.from({ length: count }, (_, i) => known[i] || 0);
    return timeline(lengths.map((duration) => ({ duration } as MapPiece)), {});
  }

  // ── pieces ─────────────────────────────────────────────────────────────────

  /** A request with no answer at all (A9) is made once more, two seconds later. */
  async function ask<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      if (!noAnswer(error)) throw error;
      await new Promise<void>((done) => { timers.setTimeout(done, NO_ANSWER_RETRY_MS); });
      return request();
    }
  }

  function pieceOf(sectionIndex: number, piece: number): Promise<Got> {
    const section = order[sectionIndex];
    const id = `${section.id}:${piece}`;
    if (!fetched.has(id)) {
      const sid = encodeURIComponent(section.id);
      const job = ask(() => api.post<PieceAnswer>(`/listen/articles/${articleId}/sections/${sid}/pieces/${piece}`)).then(async (data): Promise<Got> => {
        counts[section.id] = data.count;
        if (!data.count || !data.url || !data.key) return { empty: true };
        if (Array.isArray(data.times)) {
          maps.updatePiece(articleId, section.id, piece, { times: data.times, duration: data.duration, made: true });
        } else if (data.timing) {
          // Timings are made once per clip, in the background: until they
          // come the words are spaced by length, which is where most start.
          api.post<TimingAnswer>(`/listen/articles/${articleId}/sections/${sid}/pieces/${piece}/timing`)
            .then((got) => {
              if (Array.isArray(got?.times)) maps.updatePiece(articleId, section.id, piece, { times: got.times, duration: got.duration });
            }).catch(() => {});
        }
        const uri = await deps.clips.clipFile(data.key, data.url, data.content_type);
        return { empty: false, uri, key: data.key, contentType: data.content_type || null, count: data.count };
      });
      // A failure is not kept: pressing Try again asks again.
      job.catch(() => fetched.delete(id));
      fetched.set(id, job);
    }
    return fetched.get(id)!;
  }

  /** The position after this one, or null at the end of the article. */
  function after({ section, piece }: At): At | null {
    const count = counts[sectionId(section)];
    if (count && piece + 1 < count) return { section, piece: piece + 1 };
    return section + 1 < order.length ? { section: section + 1, piece: 0 } : null;
  }

  function clipOf(at: At, got: Got & { empty: false }): ListenClip {
    const line = lineOf(at.section);
    return {
      id: idOf(at), uri: got.uri, title: order[at.section]?.title || "", artist: deps.articleTitle,
      sectionStart: line.starts[at.piece] || 0, sectionTotal: line.total,
    };
  }

  const canNext = (section: number) => section + 1 < order.length;

  /** The lock screen told where the clip is in its section, and the section's
   * length (`total`, when report() has just worked it out). */
  function nowPlaying(total?: number) {
    if (!live || !currentClipId) return;
    const line = lineOf(state.at.section);
    driver.updateNowPlaying({
      id: currentClipId, sectionStart: line.starts[state.at.piece] || 0, sectionTotal: total ?? Math.max(line.total, state.place.time),
      canPrevious: true, canNext: canNext(state.at.section),
      // The icon may have come since the start (lib/listen/artwork).
      artworkUri: deps.artworkUri?.() ?? null,
    });
  }

  /** Keeps the driver's queue one piece ahead, two in the background (A5, A6). */
  function ensureAhead() {
    if (extendingTurn === turn) { extendAgain = true; return; }
    extendingTurn = turn;
    extendAgain = false;
    const mine = turn;
    (async () => {
      try {
        let pos = state.at;
        const depth = appActive() ? 1 : 2;
        for (let k = 0; k < depth; k += 1) {
          const next = after(pos);
          if (!next) break;
          if (next.section !== pos.section) maps.loadMap(articleId, sectionId(next.section));
          const id = idOf(next);
          if (!queued.includes(id)) {
            const got = await pieceOf(next.section, next.piece);
            if (mine !== turn || !live || destroyed) return;
            // Nothing to say there: the queue runs out after this, and the
            // end of it moves on (onClip null).
            if (got.empty) break;
            const last = queued.length ? queued[queued.length - 1] : currentClipId;
            if (last !== idOf(pos)) return;
            driver.append(clipOf(next, got));
            queued.push(id);
          }
          pos = next;
        }
      } catch {
        // The next piece failed: the queue runs out, and asking for it again
        // then shows the error where it belongs.
      } finally {
        if (extendingTurn === mine) {
          extendingTurn = -1;
          if (extendAgain && mine === turn) { extendAgain = false; ensureAhead(); }
        }
      }
    })();
  }

  // ── telling ────────────────────────────────────────────────────────────────

  /** Tell the read-along where the voice is, and move the seek bar. */
  function report(extra: Partial<ReadPosition> = {}) {
    // At the end nothing is being read: finish() put the light out, and
    // nothing that comes after (the app back in front, a late map or
    // timing, the frame loop's last tick) lights the last piece again (W13).
    if (destroyed || state.status === "done") return;
    const { section, piece } = state.at;
    const line = lineOf(section);
    const now = driver.position();
    const mine = live && currentClipId === idOf(state.at) && now.id === currentClipId;
    const t = mine ? now.time || 0 : aimedAt;
    const duration = mine ? now.duration || 0 : 0;
    const time = (line.starts[piece] || 0) + t;
    const total = Math.max(line.total, time);
    const old = state.place;
    // Not in the background: nobody sees the seek bar, and each move would
    // draw the article screen again four times a second. foreground()
    // catches it up.
    if (appActive() && (Math.abs(old.time - time) >= 0.2 || Math.abs(old.total - total) >= 0.2)) set({ place: { time, total } });
    if (Math.abs(total - lastTotal) >= 0.5) { lastTotal = total; nowPlaying(total); }
    // While the seek bar is held the highlight is the thumb's (preview), not the voice's.
    if (state.dragging != null) return;
    deps.onPosition?.({
      section, sectionId: sectionId(section), piece, time: t, duration, playing: state.status === "playing", ...extra,
    });
  }

  function newSection(section: number) {
    // The page follows a new section, not every piece of one: a reader who
    // scrolled away mid-section is not pulled back each time a piece starts.
    if (shownSection !== section) {
      shownSection = section;
      deps.onSection?.(sectionId(section));
    }
  }

  // ── playing ────────────────────────────────────────────────────────────────

  async function play(position: At, offset = 0): Promise<void> {
    if (destroyed) return;
    const mine = ++turn;
    live = false;
    currentClipId = null;
    queued = [];
    aimedAt = offset > 0 ? offset : 0;
    offlineError = false;
    set({ at: position, problem: "", status: "loading" });
    maps.loadMap(articleId, sectionId(position.section));
    newSection(position.section);
    try {
      const got = await pieceOf(position.section, position.piece);
      if (mine !== turn) return;
      if (got.empty) {
        const next = after({ section: position.section, piece: Infinity });
        if (next) play(next);
        else finish();
        return;
      }
      const clip = clipOf(position, got);
      // `paused` instead of playing: a browser that wanted a tap first, or
      // an iPhone during a call (it plays when the call ends, onState).
      const answer = await driver.start([clip], offset > 0 ? offset : 0, {
        rate: state.speed, muted: state.muted, artworkUri: deps.artworkUri?.() ?? null,
        canPrevious: true, canNext: canNext(position.section),
      });
      if (mine !== turn) return;
      live = true;
      currentClipId = clip.id;
      lastTotal = clip.sectionTotal;
      // A browser that would not play without a tap: paused, not failed.
      if (!answer?.playing) { set({ status: "paused" }); report(); return; }
      set({ status: "playing", played: true });
      report();
      ensureAhead();
    } catch (error) {
      if (mine !== turn) return;
      // The server paused new audio (the voice's limit, a 429, or its
      // account out of credit, a 402): the rest is made when the pause
      // ends. Not an error to the listener; asked again now and then
      // (WAITING_RETRY_MS).
      const key = errorKey(error);
      if (key === "error_paused") { set({ status: "waiting" }); return; }
      offlineError = noAnswer(error) || !isOnline();
      set({ problem: key, status: "error" });
    }
  }

  function finish() {
    live = false;
    currentClipId = null;
    queued = [];
    shownSection = null;
    set({ status: "done" });
    deps.onSection?.(null);
    deps.onPosition?.(null);
  }

  // ── the driver's events ────────────────────────────────────────────────────

  function onClip(e: { id: string | null; previousId: string | null }) {
    if (!live || destroyed) return;
    if (e.id == null) {
      // The queue ran out. A clip handed over just as it did is played by
      // the driver when it arrives (another onClip follows).
      if (queued.length) return;
      live = false;
      currentClipId = null;
      const next = after(state.at);
      if (next) play(next);
      else finish();
      return;
    }
    if (e.id === currentClipId) return;
    const pos = positionOf(e.id);
    if (!pos) return;
    const at = queued.indexOf(e.id);
    queued = at >= 0 ? queued.slice(at + 1) : [];
    currentClipId = e.id;
    aimedAt = 0;
    set({ at: pos, status: state.status === "loading" ? "playing" : state.status, played: true });
    maps.loadMap(articleId, sectionId(pos.section));
    newSection(pos.section);
    lastTotal = -1;
    report();
    ensureAhead();
  }

  function onState(e: { playing: boolean; buffering: boolean }) {
    if (!live || destroyed) return;
    if (e.playing && (state.status === "paused" || state.status === "loading")) {
      set({ status: "playing", played: true });
      // A start that came back paused (above) queued nothing ahead yet.
      ensureAhead();
    } else if (!e.playing && state.status === "playing") set({ status: "paused" });
    report({ playing: e.playing });
  }

  function onPosition(e: { id: string; time: number; duration: number }) {
    if (!live || destroyed || e.id !== currentClipId) return;
    if (e.duration > 0) {
      heard[e.id] = e.duration;
      const pos = positionOf(e.id);
      const map = pos ? maps.mapNow(articleId, sectionId(pos.section)) : null;
      const r = measuredRate(pos ? map?.pieces?.[pos.piece] : null, e.duration);
      if (r) rate = r;
    }
    report();
  }

  function onRemote(e: { command: RemoteCommand; seconds?: number }) {
    if (destroyed) return;
    switch (e.command) {
      case "play":
        // Done natively when there was a clip to play; otherwise (the end,
        // an error, a wait, held by another screen) it is Play. A dry queue
        // (loading) is already asking for its piece, and plays it when it
        // comes.
        if (state.status !== "playing" && !(state.status === "paused" && live)) toggle();
        break;
      case "pause":
        if (state.status === "loading" || state.status === "waiting") hold();
        break;
      case "toggle":
        if (!live) toggle();
        break;
      case "next": next(); break;
      case "previous": previous(); break;
      case "skipForward": skip(e.seconds || SKIP_SECONDS); break;
      case "skipBackward": skip(-(e.seconds || SKIP_SECONDS)); break;
      case "seekTo": if (Number.isFinite(e.seconds)) goTo(state.at.section, e.seconds as number); break;
    }
  }

  function onError(e: { id: string | null; message: string }) {
    if (!live || destroyed || (e.id != null && e.id !== currentClipId)) return;
    // A clip this phone cannot play (or a broken file): deleted, so Try
    // again downloads it afresh.
    const pos = e.id ? positionOf(e.id) : state.at;
    if (pos) {
      const id = idOf(pos);
      fetched.get(id)?.then((got) => { if (!got.empty) deps.clips.forgetClip(got.key, got.contentType); }).catch(() => {});
      fetched.delete(id);
    }
    turn += 1;
    live = false;
    currentClipId = null;
    queued = [];
    offlineError = false;
    set({ problem: "error_failed", status: "error" });
  }

  subscriptions.push(
    driver.addListener("onClip", onClip),
    driver.addListener("onState", onState),
    driver.addListener("onPosition", onPosition),
    driver.addListener("onRemote", onRemote),
    driver.addListener("onInterruption", (e) => { if (e.phase === "began" && state.status === "playing") set({ status: "paused" }); }),
    driver.addListener("onRoute", () => { if (state.status === "playing") set({ status: "paused" }); }),
    driver.addListener("onError", onError),
  );
  // A map or a piece's timings arrived: the seek bar's length may change.
  const offMaps = maps.subscribe(() => report());
  // The connection back after an error that was the connection (A11).
  const offOnline = deps.onOnlineChange?.(() => {
    if (isOnline() && state.status === "error" && offlineError) play(state.at, aimedAt);
  });

  // ── moving about ───────────────────────────────────────────────────────────

  /** Play from `seconds` into section `sectionIndex`. */
  async function goTo(sectionIndex: number, seconds: number) {
    const index = Math.max(0, Math.min(order.length - 1, sectionIndex));
    await maps.loadMap(articleId, sectionId(index));
    if (destroyed) return;
    const { piece, offset } = pieceAt(lineOf(index), seconds);
    const here = state.at;
    if (index === here.section && piece === here.piece && live && currentClipId === idOf(here)) {
      if (state.status === "done") { play({ section: index, piece }, offset); return; }
      await driver.seek(offset);
      report();
      nowPlaying();
      return;
    }
    play({ section: index, piece }, offset);
  }

  /** Skip by `delta` seconds, across pieces and into the section either side. */
  async function skip(delta: number) {
    const { section, piece } = state.at;
    const line = lineOf(section);
    const now = (line.starts[piece] || 0) + (live ? driver.position().time || 0 : aimedAt);
    const target = now + delta;
    if (target < 0) {
      if (section === 0) { goTo(section, 0); return; }
      await maps.loadMap(articleId, sectionId(section - 1));
      goTo(section - 1, Math.max(0, lineOf(section - 1).total + target));
      return;
    }
    if (target >= line.total - 0.05 && line.total > 0) {
      if (section + 1 < order.length) goTo(section + 1, Math.max(0, target - line.total));
      else goTo(section, Math.max(0, line.total - 0.1));
      return;
    }
    goTo(section, target);
  }

  /** From the read-along: play section `sectionIndex` from `seconds` into piece `piece`. */
  function jump(sectionIndex: number, piece: number, seconds = 0) {
    if (sectionIndex < 0 || sectionIndex >= order.length) return;
    const here = state.at;
    if (sectionIndex === here.section && piece === here.piece && live && currentClipId === idOf(here)) {
      driver.seek(seconds).then(() => {
        if (state.status !== "playing") { driver.play(); set({ status: "playing" }); }
        report();
      }).catch(() => {});
      return;
    }
    play({ section: sectionIndex, piece }, seconds);
  }

  /** Play or pause; from the end, again from the top; after an error or a wait, the same place again. */
  function toggle() {
    const status = state.status;
    if (status === "playing") { driver.pause(); set({ status: "paused" }); return; }
    if (status === "paused") {
      if (live) { driver.play(); set({ status: "playing" }); } else play(state.at, aimedAt);
      return;
    }
    if (status === "done") { play({ section: 0, piece: 0 }); return; }
    if (status === "error" || status === "waiting") play(state.at, status === "error" ? aimedAt : 0);
  }

  /** Paused where it is (another screen opened over the article). A piece
   * still on its way is not played when it comes. */
  function hold() {
    if (state.status === "playing") { driver.pause(); set({ status: "paused" }); return; }
    if (state.status === "loading" || state.status === "waiting") {
      turn += 1;
      // Always, not only when live: a new turn (Next, a skip into another
      // piece, a sentence tapped) leaves the clip before it, and the one
      // queued after that, playing until its own piece comes. Pausing an
      // empty or ended player does nothing.
      driver.pause();
      set({ status: "paused" });
    }
  }

  function previous() {
    // A few seconds into a section, "previous" means from its top.
    const time = live ? driver.position().time || 0 : aimedAt;
    const restart = state.at.piece > 0 || time > PREVIOUS_RESTART_S;
    play({ section: restart ? state.at.section : Math.max(0, state.at.section - 1), piece: 0 });
  }

  function next() {
    if (state.at.section + 1 < order.length) play({ section: state.at.section + 1, piece: 0 });
  }

  function changeSpeed(value: number) {
    set({ speed: value });
    deps.onSpeed?.(value);
    driver.setRate(value);
    nowPlaying();
  }

  function setMuted(muted: boolean) {
    set({ muted });
    driver.setMuted(muted);
  }

  /** While the seek bar is held: the highlight goes where the thumb is, the voice waits. */
  function preview(seconds: number) {
    set({ dragging: seconds });
    const { section } = state.at;
    const { piece, offset } = pieceAt(lineOf(section), seconds);
    deps.onPosition?.({ section, sectionId: sectionId(section), piece, time: offset, duration: 0, playing: false, preview: true });
  }

  /** Released: play from there. */
  function commit(seconds?: number) {
    const target = seconds ?? state.dragging ?? state.place.time;
    set({ dragging: null });
    goTo(state.at.section, target);
  }

  /** Back in front: the highlight and the dock catch up at once (A7);
   * nothing at the end of the article (report() says nothing then). */
  function foreground() {
    if (state.status === "done") return;
    report();
    ensureAhead();
  }

  /** Into the background: one more piece queued (A6). */
  function background() {
    ensureAhead();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    turn += 1;
    live = false;
    subscriptions.forEach((s) => { try { s.remove(); } catch { /* gone */ } });
    offMaps();
    offOnline?.();
    if (waitingTimer != null) timers.clearTimeout(waitingTimer);
    if (preparingTimer != null) timers.clearTimeout(preparingTimer);
    driver.stop();
    deps.onPosition?.(null);
    listeners.clear();
  }

  return {
    getState: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    /** Starts at `startAt`, and asks the server to make the rest behind it. */
    start() {
      statusEffects();
      play(state.at);
      // The rest of the article behind it, on the server, in reading order
      // from here (routers/listen `prepare`). A failure is the server's.
      api.post(`/listen/articles/${articleId}/prepare`, { sections: order.map((item) => item.id), start: order[state.at.section]?.id })
        .catch(() => {});
    },
    play, goTo, skip, jump, toggle, hold, previous, next, changeSpeed, setMuted, preview, commit,
    retry: () => play(state.at, aimedAt),
    /** Every frame while playing in front (A7): where the voice is. */
    tick: () => report(),
    foreground, background, destroy,
    lineOf,
    order,
    articleId,
    isLive: () => live,
  };
}

export type Engine = ReturnType<typeof createEngine>;
