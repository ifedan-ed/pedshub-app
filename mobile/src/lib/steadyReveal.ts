// The website's frontend/src/utils/steadyReveal.js, for the app: AI Mode's
// answer as it streams in, shown at a steady pace (lib/steadyText.ts,
// src/app/(app)/ai.tsx). Keep the two the same.
//
// Tokens do not arrive evenly: a burst of words, a pause while the model
// thinks, another burst. Painting each burst as it lands makes the answer
// jump forward in lumps. So what has arrived is kept as a buffer and shown a
// whole word at a time on every animation frame, at a steady rate that rises
// with the buffer: the further behind the screen is, the faster it reveals,
// so it never falls more than a fraction of a second behind the stream.
// When the stream ends the whole answer shows at once (the answer kept),
// so nothing waits on the pace.
//

export type RevealSettings = { minCps: number; lagMs: number; maxFrameMs: number; maxDebt: number; settleMs: number };

export const REVEAL: RevealSettings = {
  // The slowest pace, in characters a second (about 24 words a second): what
  // the reveal runs at when it has caught up and the stream is slow.
  minCps: 120,
  // How far behind the stream the reveal aims to stay: the rate is the
  // buffer's length over this, so a steady stream is shown this far behind
  // it and a sudden burst is caught up with in about a second.
  lagMs: 250,
  // A frame longer than this (a tab in the background, a stalled phone)
  // counts as this long, so the reveal does not leap.
  maxFrameMs: 250,
  // How much a long word (a link, a drug name) may run the pace into debt.
  maxDebt: 24,
  // The word still arriving is held back (it may be half a word), but not
  // for ever: when nothing more has arrived for this long, the stream has
  // paused (a search, a figure being drawn) and it is shown as it is.
  settleMs: 400
};

/**
 * One frame's step: how far into `target` to show after `dtMs` more, from
 * `shown` characters with `budget` characters of pace in hand.
 * Returns { shown, budget }. Always stops at the end of a word: the text
 * after the last space is a word still arriving, and is not shown.
 */
export function nextReveal(target: string, shown: number, budget: number, dtMs: number, settings?: RevealSettings): { shown: number; budget: number } {
  let s = settings || REVEAL;
  let text = String(target || '');
  let at = Math.min(Math.max(0, shown | 0), text.length);
  let backlog = text.length - at;
  if (backlog <= 0) return { shown: at, budget: 0 };
  let dt = Math.min(Math.max(0, dtMs || 0), s.maxFrameMs);
  let cps = Math.max(s.minCps, backlog * 1000 / s.lagMs);
  let want = at + (budget || 0) + cps * dt / 1000;
  // The furthest a whole word reaches: up to the last white space.
  let limit = lastSpace(text);
  if (limit <= at) return { shown: at, budget: 0 };
  let reach = Math.floor(want);
  if (reach <= at) return { shown: at, budget: want - at };
  if (reach >= limit) return { shown: limit, budget: 0 };
  // Out to the end of the word the pace lands in.
  let end = reach;
  while (end < limit && !/\s/.test(text[end])) end += 1;
  return { shown: end, budget: Math.max(-s.maxDebt, want - end) };
}

function lastSpace(text: string): number {
  for (let i = text.length - 1; i >= 0; i--) if (/\s/.test(text[i])) return i + 1 === text.length ? text.length : i;
  return 0;
}

/**
 * A reveal driven by animation frames. `show(text)` is called with the part
 * to show whenever it grows. `update(text)` gives it what has arrived so far;
 * `stop()` ends it (always called before the caller's final render, so a late
 * frame cannot draw over it).
 *
 * It runs only while there is something to reveal: once caught up it stops
 * asking for frames, and the next update wakes it. Caught up but for a word
 * still arriving, it waits settleMs for more, then shows that word too.
 *
 * `options.initial`: text already on the screen when it starts (shown as it
 * is, not revealed again). `options.requestFrame` / `cancelFrame`: the frame
 * clock, for tests.
 */
export function createSteadyReveal(show: (text: string) => void, options?: {
  initial?: string; settings?: RevealSettings;
  requestFrame?: (fn: (now: number) => void) => number; cancelFrame?: (frame: number) => void;
}) {
  let opts = options || {};
  let settings = opts.settings || REVEAL;
  let raf: (fn: (now: number) => void) => number = opts.requestFrame || ((fn) => requestAnimationFrame(fn));
  let cancel: (frame: number) => void = opts.cancelFrame || ((frame) => cancelAnimationFrame(frame));
  let target = String(opts.initial || '');
  let shown = target.length;
  let budget = 0;
  let last: number | null = null;
  let frame: number | null = null;
  let settle: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  function tick(now: number) {
    frame = null;
    if (stopped) return;
    let step = nextReveal(target, shown, budget, last === null ? 0 : now - last, settings);
    last = now;
    budget = step.budget;
    if (step.shown !== shown) {
      shown = step.shown;
      show(target.slice(0, shown));
      frame = raf(tick);
      return;
    }
    // No word to add. Behind the last whole word only by the pace: wait
    // for the next frame. Caught up with every whole word: rest until the
    // next update, and show the word still arriving if none comes soon.
    if (budget < 0 || nextReveal(target, shown, 1e6, 0, settings).shown > shown) { frame = raf(tick); return; }
    last = null;
    if (shown < target.length) settle = setTimeout(settleWord, settings.settleMs);
  }

  function settleWord() {
    settle = null;
    if (stopped || shown >= target.length) return;
    shown = target.length;
    show(target);
  }

  return {
    update: function (text: string) {
      if (stopped) return;
      target = String(text || '');
      if (shown > target.length) shown = target.length;
      if (settle !== null) { clearTimeout(settle); settle = null; }
      if (frame === null && shown < target.length) frame = raf(tick);
    },
    stop: function () {
      stopped = true;
      if (frame !== null) cancel(frame);
      if (settle !== null) clearTimeout(settle);
      frame = null;
      settle = null;
    },
    /** What is on screen now. */
    shownText: function () { return target.slice(0, shown); }
  };
}
