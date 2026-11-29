// A study sitting, kept the website's way (frontend/src/pages/FlashcardStudyPage.jsx):
// the cards still to be seen in order, and the learning cards waiting for
// their step, each with the moment it is due back. A press moves on at once
// on the strength of the card's own buttons (a step under half a day brings
// it back in this sitting); the server's answer then puts that guess right.
// Every press is kept in a trail, so Undo can take the last one back.
//
// Pure functions over an immutable state, so the screen and the tests share them.
import type { Card } from "./types";

export type Kind = "new" | "learning" | "review";
export type StudyCard = Card & { _kind: Kind };
export type Waiting = { card: StudyCard; at: number };
export type Counts = { new: number; learning: number; review: number };
export type Snapshot = { main: StudyCard[]; waiting: Waiting[]; counts: Counts; done: number };
export type Step = { cardId: number; card?: StudyCard; clientId?: string; before: Snapshot; back?: boolean; local?: boolean };
export type Sitting = Snapshot & { trail: Step[] };

/** The server's answer to a rating: where the card went. */
export type Verdict = {
  again_today?: boolean; due_at?: string | null; labels?: Card["labels"]; intervals?: Card["intervals"];
  state?: string; is_leech?: boolean; suspended?: boolean;
};

/** How far ahead a learning card may be shown when nothing else is left: Anki's learn-ahead limit. */
export const LEARN_AHEAD_MS = 20 * 60 * 1000;

const take = <T extends { card?: StudyCard; id?: number }>(list: T[], id: number): T[] =>
  list.filter((item) => (item.card ? item.card.id : item.id) !== id);

const snapshot = (s: Sitting): Snapshot => ({ main: s.main, waiting: s.waiting, counts: s.counts, done: s.done });

/** A queue from /flashcards/queue, /flashcards/{deck}/study or /flashcards/exam/weakest. */
export function fromQueue(body: { learning?: Card[]; review?: Card[]; new?: Card[] }, now = Date.now()): Sitting {
  const learning = (body.learning || []).map((card) => ({ ...card, _kind: "learning" as const }));
  const review = (body.review || []).map((card) => ({ ...card, _kind: "review" as const }));
  const fresh = (body.new || []).map((card) => ({ ...card, _kind: "new" as const }));
  // Learning cards that are already due go first; the rest wait.
  const ready = learning.filter((card) => !card.due_at || new Date(card.due_at).getTime() <= now);
  const later = learning.filter((card) => card.due_at && new Date(card.due_at).getTime() > now)
    .map((card) => ({ card, at: new Date(card.due_at as string).getTime() }));
  return {
    main: [...ready, ...review, ...fresh], waiting: later,
    counts: { new: fresh.length, learning: learning.length, review: review.length }, done: 0, trail: [],
  };
}

/** Custom study's cards (/deck-study/custom): gone through once, nothing recorded. */
export function fromCustom(body: { cards?: Card[] }): Sitting {
  const cards = (body.cards || []).map((card) => ({ ...card, _kind: (card.state === "new" ? "new" : "review") as Kind }));
  return {
    main: cards, waiting: [], done: 0, trail: [],
    counts: { new: cards.filter((c) => c._kind === "new").length, learning: 0, review: cards.filter((c) => c._kind !== "new").length },
  };
}

/** Which card is up: a learning card whose step has come, else the next in
 * line, else a learning card inside the learn-ahead window. */
export function current(s: Snapshot, now = Date.now()): StudyCard | null {
  const due = s.waiting.filter((w) => w.at <= now).sort((a, b) => a.at - b.at)[0];
  if (due) return due.card;
  if (s.main.length) return s.main[0];
  const ahead = [...s.waiting].sort((a, b) => a.at - b.at)[0];
  if (ahead && ahead.at - now <= LEARN_AHEAD_MS) return ahead.card;
  return null;
}

/** When the next waiting learning card comes back, if nothing is up now. */
export function nextWaiting(s: Snapshot): number | null {
  return s.waiting.length ? Math.min(...s.waiting.map((w) => w.at)) : null;
}

/** The sitting after `card` is answered, with `out` saying where it went. */
export function advance(s: Sitting, card: StudyCard, out: Verdict, clientId?: string): Sitting {
  let waiting = take(s.waiting, card.id);
  const counts = { ...s.counts };
  if (card._kind && counts[card._kind] > 0) counts[card._kind] -= 1;
  const back = !!(out.again_today && out.due_at);
  if (back) {
    // Back within the sitting, with the buttons it now has.
    const updated: StudyCard = { ...card, _kind: "learning", labels: out.labels || card.labels, intervals: out.intervals || card.intervals, state: out.state || card.state };
    waiting = [...waiting, { card: updated, at: new Date(out.due_at as string).getTime() }];
    counts.learning += 1;
  }
  return {
    trail: [...s.trail, { cardId: card.id, card, clientId, before: snapshot(s), back }],
    main: take(s.main, card.id), waiting, counts, done: s.done + 1,
  };
}

/** A press, before the server has answered: the card's own button says
 * where it goes (a step under half a day brings it back today). */
export function rate(s: Sitting, card: StudyCard, rating: number, clientId: string, now = Date.now()): Sitting {
  const days = card.intervals?.[String(rating)];
  const soon = typeof days === "number" && days < 0.5;
  return advance(s, card, soon ? { again_today: true, due_at: new Date(now + days * 86400000).toISOString() } : {}, clientId);
}

/** The server's answer to a press, once it lands: the guess made at the
 * press put right, in the sitting and in every undo step taken since.
 * `showing` is the card on screen now. `leech` says the card was suspended. */
export function settle(s: Sitting, clientId: string, out: Verdict, showing: number | null): { sitting: Sitting; leech: boolean } {
  const at = s.trail.findIndex((step) => step.clientId === clientId);
  // Undone meanwhile, or a press from an earlier visit: nothing to correct.
  if (at < 0) return { sitting: s, leech: false };
  const step = s.trail[at];
  // A later press on the same card has already decided where it is.
  if (s.trail.slice(at + 1).some((later) => later.cardId === step.cardId)) return { sitting: s, leech: false };
  const leech = !!(out.is_leech && out.suspended);
  const back = !leech && !!(out.again_today && out.due_at);
  const id = step.cardId;
  const onScreen = showing === id;
  const fix = (list: Waiting[]): Waiting[] => {
    const old = list.find((w) => w.card.id === id);
    // Not yanked from under the learner: a card already back on screen keeps
    // its place, with its buttons brought up to date.
    if (!back && old && onScreen && !leech) return list;
    const rest = take(list, id);
    if (!back) return rest;
    const base: StudyCard = old?.card || { ...(step.card as StudyCard), _kind: "learning" };
    return [...rest, {
      card: { ...base, labels: out.labels || base.labels, intervals: out.intervals || base.intervals, state: out.state || base.state },
      at: new Date(out.due_at as string).getTime(),
    }];
  };
  const shift = (step.back ? -1 : 0) + (back ? 1 : 0);
  const recount = (c: Counts): Counts => (shift ? { ...c, learning: Math.max(0, (c.learning || 0) + shift) } : c);
  const trail = s.trail.map((t, j) => {
    if (j === at) return { ...t, back };
    if (j < at) return t;
    return { ...t, before: { ...t.before, waiting: fix(t.before.waiting), main: leech ? take(t.before.main, id) : t.before.main, counts: recount(t.before.counts) } };
  });
  return {
    sitting: { ...s, waiting: fix(s.waiting), main: leech ? take(s.main, id) : s.main, counts: recount(s.counts), trail },
    leech,
  };
}

/** Custom study records nothing: Again puts the card at the back of the run. */
export function rateCustom(s: Sitting, card: StudyCard, rating: number): Sitting {
  const rest = take(s.main, card.id);
  const step: Step = { cardId: card.id, before: snapshot(s), local: true };
  if (rating === 1) return { ...s, trail: [...s.trail, step], main: [...rest, card] };
  return {
    ...s, trail: [...s.trail, step], main: rest, done: s.done + 1,
    counts: { ...s.counts, [card._kind]: Math.max(0, (s.counts[card._kind] || 0) - 1) },
  };
}

/** The sitting as it was before the last press. */
export function undone(s: Sitting): Sitting {
  const last = s.trail[s.trail.length - 1];
  if (!last) return s;
  return { ...last.before, trail: s.trail.slice(0, -1) };
}

/** A card buried or suspended: out of this sitting. */
export function flagged(s: Sitting, card: StudyCard): Sitting {
  return {
    ...s, main: take(s.main, card.id), waiting: take(s.waiting, card.id),
    counts: { ...s.counts, [card._kind]: Math.max(0, (s.counts[card._kind] || 0) - 1) },
  };
}

/** The time now, read when something happens (a press, a card put up). */
export const clock = () => Date.now();

/** What POST /flashcards/cards/{id}/review gets for a press: the website's body. */
export function pressBody(rating: number, clientId: string, shownAt: number, now = clock()) {
  return { rating, client_id: clientId, reviewed_at: new Date(now).toISOString(), duration_ms: Math.max(0, now - shownAt) };
}

/** "5 minutes", "2 hours": how long until a time. */
export function until(at: number | string | null | undefined, now = Date.now()): string {
  if (!at) return "";
  const minutes = Math.max(1, Math.round((new Date(at).getTime() - now) / 60000));
  return minutes < 60 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : `${Math.round(minutes / 60)} hours`;
}
