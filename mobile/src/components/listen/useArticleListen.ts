// Listen on the article screen: starting and stopping it, the player's
// state for the dock, the read-along's view of the text, and following
// (keeping what is read in sight). The website's ArticleReader.jsx and
// useReadAlong.js, for a FlatList of rows instead of a page.
//
// What starts, stops and pauses it (A14, docs/limits.md "App"):
// - It starts at the section under the reader's eye (W5), with fresh maps.
// - Closing the player, switching version, leaving the article (its screen
//   unmounts) and signing out stop it; Listen on another article stops this
//   one (lib/listen/session).
// - Another screen of the app opened over the article (a cross-reference,
//   another article) pauses it: back on the article, the player is there,
//   paused. The phone locked or another app in front do not: it plays on.
// - In the background no highlight is drawn and the following check does
//   not run; back in front it catches up at once (A7). The end of the
//   article puts the light out even in the background.
// - The lock screen's icon (iPhone) is read when the screen opens, so the
//   first Listen has it (lib/listen/artwork).
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type RefObject } from "react";
import { AppState, FlatList, Platform, type View } from "react-native";
import { useFocusEffect } from "expo-router";

import ListenAudio from "../../../modules/listen-audio";
import { anchor } from "@/lib/listen/anchors";
import { artworkReady, artworkUri, loadArtwork } from "@/lib/listen/artwork";
import { clipFile, forgetClip, pruneClips, releaseClips } from "@/lib/listen/clips";
import { rememberSpeed, startSpeed, useListenConfig, useSavedSpeed, type ListenConfig } from "@/lib/listen/config";
import { createEngine, type Engine, type EngineState } from "@/lib/listen/engine";
import { band, CHECK_MS, follow, inBand, litLineY, scrollBy } from "@/lib/listen/follow";
import { resetMaps } from "@/lib/listen/maps";
import { reduceMotion } from "@/lib/listen/motion";
import { sectionText, type Part, type SectionText } from "@/lib/listen/pageText";
import * as paint from "@/lib/listen/paint";
import { INTRO, playOrder, type ListenItem } from "@/lib/listen/plan";
import { listenSession } from "@/lib/listen/session";
import { whileActive } from "@/lib/listen/whileActive";
import { isOnline, onOnlineChange } from "@/lib/net";

/** A row of the article screen as Listen reads it. */
export type ListenRow = { key: string; section: string; title?: string; text?: string };

type ArticleLike = { id: number; title: string; summary?: string | null; content?: string | null };
type SectionLike = { id: string; title: string; slug?: string | null; parent_id?: string | null };

/** How tall a line of text is taken to be, to keep it whole inside the band. */
const LINE = 26;
/** Points between the player's top and the band's foot (the chip sits there). */
const DOCK_GAP = 12;
/** A block not drawn yet (A8) is brought near this many times, NEAR_MS
 * apart, then given up on until the next sentence. */
const NEAR_TRIES = 6;
const NEAR_MS = 150;

const noEngine = () => () => {};
const noState = () => null;

// The engine's clock: timed natively (ListenAudio.setTimer), so its retries
// run with the phone locked on Android too (A2, A9).
const listenTimers = {
  setTimeout: (fn: () => void, ms: number) => ListenAudio.setTimer(fn, ms),
  clearTimeout: (t: unknown) => ListenAudio.clearTimer(t as number),
  now: () => Date.now(),
};

/** Each section's text as the screen draws it (lib/listen/pageText), made
 * when the read-along first asks for it. */
function textsOf(article: ArticleLike | null | undefined, rows: ListenRow[]) {
  const made = new Map<string, SectionText>();
  return (sectionId: string): SectionText | null => {
    if (!article) return null;
    const had = made.get(sectionId);
    if (had) return had;
    const parts: Part[] = [];
    if (sectionId === INTRO) {
      parts.push({ kind: "plain", row: `a${article.id}-h1`, key: `a${article.id}-h1`, text: article.title });
      // The summary is drawn as Markdown (its cross-references live links), so it is read as Markdown.
      if (article.summary) parts.push({ kind: "markdown", row: `a${article.id}-lede`, text: article.summary });
    }
    for (const r of rows) {
      if (r.section !== sectionId) continue;
      if (r.title != null) parts.push({ kind: "plain", row: r.key, key: r.key, text: r.title });
      else parts.push({ kind: "markdown", row: r.key, text: r.text || "" });
    }
    const text = sectionText(parts);
    made.set(sectionId, text);
    return text;
  };
}

type Live = {
  article: ArticleLike | null | undefined;
  config: ListenConfig | null;
  order: ListenItem[];
  rows: ListenRow[];
  rowIndex: Record<string, number>;
  textOf: (id: string) => SectionText | null;
  list: RefObject<FlatList<any> | null>;
  listWrap: RefObject<View | null>;
  headerHeight: RefObject<number>;
};

/** What the screen's Listen holds between renders: made once, told the
 * latest props after each render. */
function createController(setEngine: (e: Engine | null) => void, setChip: (on: boolean) => void) {
  let live: Live | null = null;
  let engine: Engine | null = null;
  let scrollY = 0;
  let listBox = { top: 0, height: 0 };
  let dockHeight = 0;
  // How many times the block `triedFor` has been brought near (NEAR_TRIES).
  let tries = 0;
  let triedFor = "";

  const owner = () => `article:${live?.article?.id}`;

  function check() {
    if (!engine || !live) return;
    const t = paint.target();
    if (!t) { setChip(false); return; }
    const node = anchor(`${t.row}:b${t.block}`);
    if (!node) {
      // Scrolled out of the list's window, so not drawn: brought near
      // first, then measured once it is. A new block (the voice moved on)
      // is tried afresh.
      const block = `${t.row}:b${t.block}`;
      if (block !== triedFor) { triedFor = block; tries = 0; }
      const index = live.rowIndex[t.row];
      if (follow.following() && index != null && tries < NEAR_TRIES) {
        tries += 1;
        try { live.list.current?.scrollToIndex({ index, viewOffset: 8, animated: false }); } catch { /* not laid out yet */ }
        setTimeout(check, NEAR_MS);
      } else if (!follow.following()) {
        setChip(true);
      }
      return;
    }
    tries = 0;
    node.measureInWindow((_x, y, _w, h) => {
      if (!live) return;
      const b = band(listBox.top, listBox.top + listBox.height - dockHeight - DOCK_GAP);
      const lineY = litLineY(y, h, t.fraction, LINE);
      const decided = follow.decide(inBand(lineY, LINE, b));
      if (decided.bring) {
        const by = scrollBy(lineY, b);
        const offset = Math.max(0, scrollY + by);
        // More than a screen away (Back to reading after a long scroll):
        // there at once. An animated scroll that far is overtaken by the
        // next sentence's, worked out from where the list last said it was
        // (its scroll reports lag behind an animation), and stalls.
        const far = Math.abs(by) > listBox.height;
        live.list.current?.scrollToOffset({ offset, animated: !far && !reduceMotion() });
        if (far) scrollY = offset;
      }
      setChip(decided.chip);
    });
  }

  function followSection(sectionId: string | null) {
    paint.setReading(sectionId);
    if (!sectionId || !follow.following() || !live) return;
    // The section's heading brought to the top, as the website opens it.
    if (sectionId === INTRO) {
      live.list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion() });
      return;
    }
    const title = live.rows.find((r) => r.section === sectionId && r.title != null);
    const index = title ? live.rowIndex[title.key] : undefined;
    if (index != null) {
      try { live.list.current?.scrollToIndex({ index, viewOffset: 8, animated: !reduceMotion() }); } catch { /* laid out later */ }
    }
  }

  /** The section under the reader's eye: the first row crossing the line
   * 56 pt under the list's top (W5); the start while the title still fills it. */
  async function underEye(): Promise<number> {
    if (!live) return 0;
    if (scrollY + 56 < (live.headerHeight.current || 0)) return 0;
    const line = listBox.top + 56;
    for (const r of live.rows) {
      const node = anchor(`${r.key}:row`);
      if (!node) continue;
      const box = await new Promise<{ y: number; h: number }>((done) => node.measureInWindow((_x, y, _w, h) => done({ y, h })));
      if (box.y + box.h > line) return Math.max(0, live.order.findIndex((item) => item.id === r.section));
    }
    return 0;
  }

  function stop() {
    const e = engine;
    if (!e) return;
    engine = null;
    listenSession.release(e);
    e.destroy();
    paint.end();
    releaseClips();
    setEngine(null);
    setChip(false);
  }

  /** Where the list is in the window now (its top is the band's). */
  function measureList(): Promise<void> {
    const node = live?.listWrap.current;
    if (!node) return Promise.resolve();
    return new Promise((done) => node.measureInWindow((_x, y, _w, h) => {
      if (h > 0) listBox = { top: y, height: h };
      done();
    }));
  }

  async function start() {
    const props = live;
    if (!props?.config || !props.article || !props.order.length) return;
    const { article, config, order } = props;
    // Inside the tap (the web build): a browser lets the audio play later
    // only because this tap played it first.
    ListenAudio.unlock();
    stop();
    await measureList();
    // Fresh maps each time: an article edited since the last listen reads its new words.
    resetMaps();
    pruneClips();
    follow.resume();
    const startAt = await underEye();
    // The lock screen's icon, read since the screen opened (at most a second more).
    await artworkReady();
    const e = createEngine({
      articleId: article.id,
      articleTitle: article.title,
      order,
      startAt,
      speed: startSpeed(config),
      driver: ListenAudio,
      clips: { clipFile, forgetClip },
      timers: listenTimers,
      artworkUri,
      appActive: () => AppState.currentState === "active" || Platform.OS === "web",
      isOnline,
      onOnlineChange,
      onSpeed: rememberSpeed,
      onSection: followSection,
      // No highlight work in the background (A7): it catches up on return.
      // Nothing being read (the end) is shown whatever the app's state, or
      // the last sentence would still be lit when it comes back.
      onPosition: (pos) => { if (!pos || Platform.OS === "web" || AppState.currentState === "active") paint.show(pos); },
    });
    engine = e;
    listenSession.claim(owner(), e);
    paint.begin({
      articleId: article.id,
      order: order.map((item) => item.id),
      textOf: (id) => live?.textOf(id) ?? null,
      // A tap on a sentence reads from it, and following starts again.
      onJump: (index, piece, seconds) => { follow.resume(); e.jump(index, piece, seconds); },
    });
    setEngine(e);
    e.start();
  }

  return {
    update(next: Live) {
      const textChanged = live != null && live.textOf !== next.textOf;
      live = next;
      if (textChanged && engine) paint.textChanged();
    },
    start,
    stop,
    check,
    /** Stopped from outside (signing out), or Listen on another article took over. */
    sessionChanged() {
      if (engine && listenSession.owner() !== owner()) {
        engine = null;
        if (listenSession.owner() == null) paint.end();
        setEngine(null);
        setChip(false);
      }
    },
    hold() { engine?.hold(); },
    backToReading() {
      follow.resume();
      setChip(false);
      tries = 0;
      check();
    },
    onScroll(y: number) { scrollY = y; },
    onTouch() { if (engine) follow.touch(); },
    onScrollEnd() { if (engine) check(); },
    setListBox(top: number, height: number) { listBox = { top, height }; },
    setDockHeight(height: number) { dockHeight = height; },
  };
}

export function useArticleListen({ article, sections, rows, rowIndex, list, listWrap, view, headerHeight }: {
  article: ArticleLike | null | undefined;
  /** The sections of the version on screen. */
  sections: SectionLike[];
  rows: ListenRow[];
  /** A row's key → its index in the list. */
  rowIndex: Record<string, number>;
  list: RefObject<FlatList<any> | null>;
  /** The View the list fills, measured for the band. */
  listWrap: RefObject<View | null>;
  /** The version on screen: switching it stops Listen. */
  view: string;
  /** How tall the list's header (title, summary, version switch) is. */
  headerHeight: RefObject<number>;
}) {
  const config = useListenConfig();
  useSavedSpeed();
  const order: ListenItem[] = useMemo(() => playOrder(article, sections), [article, sections]);
  const textOf = useMemo(() => textsOf(article, rows), [article, rows]);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [chip, setChip] = useState(false);
  const [dockHeight, setDockHeight] = useState(0);
  const [ctl] = useState(() => createController(setEngine, setChip));
  const state: EngineState | null = useSyncExternalStore(engine ? engine.subscribe : noEngine, engine ? engine.getState : noState, noState);

  useEffect(() => {
    ctl.update({ article, config, order, rows, rowIndex, textOf, list, listWrap, headerHeight });
  });

  // A new sentence, figure or row: kept in sight (or the chip shown).
  useEffect(() => {
    if (!engine) return undefined;
    let last = "";
    return paint.subscribe("*", () => {
      const t = paint.target();
      const sig = t ? `${t.row}:${t.block}:${Math.round(t.fraction * 20)}` : "";
      if (sig === last) return;
      last = sig;
      ctl.check();
    });
  }, [engine, ctl]);

  // While not following: whether the lit text is back in the band (A8).
  // Only with the app in front: there is nothing to see behind it.
  useEffect(() => {
    if (!engine) return undefined;
    return whileActive(AppState, () => {
      const timer = setInterval(() => { if (!follow.following()) ctl.check(); }, CHECK_MS);
      return () => clearInterval(timer);
    });
  }, [engine, ctl]);

  // The reader's own scrolling in a browser (the web build): a wheel, a
  // touch or a scrolling key, as the website listens for them.
  useEffect(() => {
    if (!engine || Platform.OS !== "web" || typeof window === "undefined") return undefined;
    const touched = (event: Event) => {
      if (event.type === "keydown") {
        const key = (event as KeyboardEvent).key;
        const target = event.target as HTMLElement | null;
        if (!["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(key)) return;
        if (target?.closest?.("input, textarea, [role=slider], [data-testid=listen-dock]")) return;
      }
      follow.touch();
    };
    window.addEventListener("wheel", touched, { passive: true });
    window.addEventListener("touchmove", touched, { passive: true });
    window.addEventListener("keydown", touched);
    return () => {
      window.removeEventListener("wheel", touched);
      window.removeEventListener("touchmove", touched);
      window.removeEventListener("keydown", touched);
    };
  }, [engine]);

  useEffect(() => listenSession.subscribe(() => ctl.sessionChanged()), [ctl]);

  // The lock screen's icon read now, so the first Listen has it.
  const enabled = !!config?.enabled;
  useEffect(() => { if (enabled) loadArtwork(); }, [enabled]);

  // Switching version stops it (the order no longer matches the page); so
  // does leaving the article.
  useEffect(() => () => ctl.stop(), [view, article?.id, ctl]);

  // Another screen over the article pauses it (A14).
  useFocusEffect(useCallback(() => () => ctl.hold(), [ctl]));

  // In front and behind (A6, A7).
  useEffect(() => {
    if (!engine) return undefined;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") engine.foreground();
      else engine.background();
    });
    return () => sub.remove();
  }, [engine]);

  // Every frame while playing in front, so the highlight moves with the
  // voice rather than with the player's four reports a second (A7).
  const playing = state?.status === "playing";
  useEffect(() => {
    if (!engine || !playing || typeof requestAnimationFrame === "undefined") return undefined;
    let frame = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      if (Platform.OS === "web" || AppState.currentState === "active") engine.tick();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [engine, playing]);

  return {
    config,
    order,
    canListen: !!config?.enabled && order.length > 0 && !!article,
    engine,
    state,
    start: ctl.start,
    stop: ctl.stop,
    chip,
    backToReading: ctl.backToReading,
    dockHeight,
    setDockHeight: (height: number) => { ctl.setDockHeight(height); setDockHeight(height); },
    /** For the list: where it scrolled to, and the reader's own moves. */
    onScroll: ctl.onScroll,
    onTouch: ctl.onTouch,
    onScrollEnd: ctl.onScrollEnd,
    /** The list's place in the window (measured on layout). */
    setListBox: ctl.setListBox,
  };
}
