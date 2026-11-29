// The study screen's requests, as the website's study page makes them
// (frontend/src/pages/FlashcardStudyPage.jsx).
import { api } from "./api";
import * as S from "./sitting";
import type { Card, Queue } from "./types";

/** How the study screen was opened:
 *   (nothing)                  Today across your decks   GET /flashcards/queue
 *   deck [all=1]               a deck and its sub-decks  GET /flashcards/{deck}/study [all=true]
 *   exam=1 [decks=1,2]         Before the exam, weakest  GET /flashcards/exam/weakest
 *   custom [deck] [order]      custom study              GET /deck-study/custom */
export type StudyParams = { deck?: string; all?: string; exam?: string; decks?: string; custom?: string; order?: string };
export type Loaded = { sitting: S.Sitting; title: string; deckId: number | null; exam: boolean; nextLearning: string | null };

export async function loadStudy(p: StudyParams, tz: number): Promise<Loaded> {
  if (p.custom !== undefined) {
    // The first 200 cards the search finds: a cap the owner keeps
    // (docs/limits.md); the custom study screen says " · first 200".
    const qs = new URLSearchParams({ tz: String(tz), search: p.custom, order: p.order || "due", limit: "200" });
    if (p.deck) qs.set("deck_id", p.deck);
    const body = await api.get<{ total: number; cards: Card[] }>(`/deck-study/custom?${qs}`);
    return { sitting: S.fromCustom(body), title: "Custom study", deckId: null, exam: false, nextLearning: null };
  }
  if (p.exam === "1" && !p.deck) {
    const qs = new URLSearchParams({ tz: String(tz) });
    if (p.decks) qs.set("deck_ids", p.decks);
    const body = await api.get<Queue>(`/flashcards/exam/weakest?${qs}`);
    return { sitting: S.fromQueue(body), title: body.deck?.title || "Before the exam", deckId: null, exam: true, nextLearning: body.next_learning_due || null };
  }
  const qs = new URLSearchParams({ tz: String(tz) });
  if (p.deck && p.all === "1") qs.set("all", "true");
  const body = await api.get<Queue>(p.deck ? `/flashcards/${p.deck}/study?${qs}` : `/flashcards/queue?${qs}`);
  return { sitting: S.fromQueue(body), title: body.deck?.title || "Today", deckId: body.deck?.id ?? null, exam: false, nextLearning: body.next_learning_due || null };
}

/** Where a press is sent (kept on the phone until the server has it). */
export const reviewPath = (cardId: number) => `/flashcards/cards/${cardId}/review`;

/** Take back the last rating of a card on the server. */
export const undoRating = (cardId: number) => api.post<{ card_id: number; undone: boolean }>(`/flashcards/cards/${cardId}/undo`);

/** Bury until tomorrow or suspend, for this learner only. */
export const flagCard = (cardId: number, what: "bury" | "suspend", tz: number) =>
  api.post<{ card_id: number; suspended: boolean; buried_until: string | null }>(`/flashcards/cards/${cardId}/flag`, what === "suspend" ? { suspended: true, tz } : { bury: true, tz });

/** The summary the Cards tab and Home show: today's counts only, counted up to
 *  500 (the server's most); a sitting itself holds 200 (docs/limits.md). */
export const todayCounts = (tz: number) => api.get<Queue>(`/flashcards/queue?tz=${tz}&limit=500&summary=true`);
