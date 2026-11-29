// The learner's side of the decks, with the website's requests
// (frontend/src/pages/FlashcardsPage.jsx and the study settings pages):
// a deck's preset and place in Today, its rating, starting it afresh, taking
// it off the list, and the exam date.
import { api } from "./api";
import type { Preset, StudyConfig } from "./presets";

export type DeckSettings = { preset_id: number | null; in_today: boolean };
export type BulkOp = { id: number | null; action: string; summary: string; undone_at?: string | null };
export type ExamPlan = {
  exam_date: string | null; days_left: number | null; passed: boolean; ramp: boolean;
  tail_days: number; ramp_days: number; ramp_target: number; desired_retention: number; retention_today: number;
  new_per_day: number; unseen: number | null; pace: { per_day: number; days: number; finish_by: string } | null;
};
/** The study pages' admin-editable text (`study_*`), and custom study's ready-made searches. */
export type Copy = Partial<Record<`study_${string}`, string>> & { custom?: { key: string; label: string; description: string; search: string }[] };

const tz = () => new Date().getTimezoneOffset();

/** A deck's preset (null: the learner's own settings) or whether it is in Today. */
export const setDeckSettings = (deckId: number, changes: Partial<DeckSettings>) =>
  api.put<DeckSettings>(`/deck-study/decks/${deckId}`, changes);

export const rateDeck = (deckId: number, rating: number) =>
  api.post<{ my_rating: number; avg_rating: number; rating_count: number }>(`/flashcards/${deckId}/rate`, { rating });

/** How many of the deck's cards (sub-decks included) the learner has started. */
export const deckProgress = (deckId: number) => api.get<{ deck_id: number; started: number }>(`/deck-study/decks/${deckId}/progress`);

/** Every started card in the deck back to new, as one bulk action Undo can take back.
 * The offset is sent negated, exactly as the website sends it; a reset does not read it. */
export const resetDeck = (deckId: number) => api.post<BulkOp>(`/deck-study/decks/${deckId}/reset`, { tz: -new Date().getTimezoneOffset() });

export const undoBulk = (opId: number) => api.post<BulkOp>(`/deck-study/bulk/${opId}/undo`);

export const removeDeck = (deckId: number) => api.del(`/flashcards/${deckId}/mine`);
export const addDeck = (deckId: number) => api.put(`/flashcards/${deckId}/mine`);

export const examPlan = () => api.get<ExamPlan>(`/flashcards/exam?tz=${tz()}`);
/** Set or change the exam date (null clears it), or turn the ramp on or off. */
export const setExam = (body: { exam_date?: string | null; ramp?: boolean }) => api.put<ExamPlan>("/flashcards/exam", { ...body, tz: tz() });

/** The learner's own study settings (Anki's deck options). */
export const prefs = () => api.get<StudyConfig>("/flashcards/prefs");
export const setPrefs = (changes: Partial<StudyConfig>) => api.put<StudyConfig>("/flashcards/prefs", changes);

/** Steps in minutes, written as the website writes them: "1m 10m", "1h 1d". */
export const stepsText = (steps?: number[]) => (steps || []).map((s) => (s >= 1440 ? `${s / 1440}d` : s >= 60 ? `${s / 60}h` : `${s}m`)).join(" ");
/** "1m 10m 1d" back to minutes; NaN for a step that can't be read. */
export const parseSteps = (text: string) => text.split(/[\s,]+/).filter(Boolean).map((part) => {
  const match = part.match(/^(\d+(?:\.\d+)?)([mhd]?)$/i);
  if (!match) return NaN;
  const n = Number(match[1]);
  return match[2].toLowerCase() === "d" ? n * 1440 : match[2].toLowerCase() === "h" ? n * 60 : n;
});

export type RetentionRow = { period?: string; young: number | null; young_count: number; mature: number | null; mature_count: number; total: number | null; total_count?: number };
export type Fsrs = {
  personal: boolean; enough: boolean; reviews: number; needed: number;
  last?: { fitted_at?: string; outcome?: string; loss_before?: number; loss_after?: number } | null;
  desired_retention: number; retention: Record<string, RetentionRow>; workload: { retention: number; per_day: number; current?: boolean }[];
};
export const fsrs = () => api.get<Fsrs>(`/deck-study/fsrs?tz=${tz()}`);
export const optimise = () => api.post<{ job_id: string }>("/deck-study/fsrs/optimise");
export const resetFsrs = () => api.post("/deck-study/fsrs/reset");
export type Job = { status: string; fsrs?: string; error?: string; steps?: { message: string }[] };
export const job = (id: string) => api.get<Job>(`/deck-study/jobs/${id}`);

/** Cards a search finds, for custom study: `limit: 1` to count them only. */
export const customStudy = (search: string, deckId: string, limit: number, order = "due") => {
  const qs = new URLSearchParams({ search, tz: String(tz()), limit: String(limit), order });
  if (deckId) qs.set("deck_id", deckId);
  return api.get<{ total: number; cards: unknown[]; search: string }>(`/deck-study/custom?${qs}`);
};

export type BrowseCard = {
  id: number; deck_id: number; deck_title: string | null; card_type: string; front: string; tags: string[]; state: string;
  due_at: string | null; interval_days: number | null; lapses: number; reps: number; suspended: boolean; buried: boolean; is_leech: boolean; withdrawn: boolean;
};
/** Where a card stands, as the website says it: new, due, tomorrow, in N days. */
export function dueText(card: { due_at: string | null }, now = Date.now()): string {
  if (!card.due_at) return "new";
  const days = Math.round((new Date(card.due_at).getTime() - now) / 86400000);
  if (days <= 0) return "due";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

const browseQuery = (search: string, deckId: string) => {
  const qs = new URLSearchParams({ search, tz: String(tz()) });
  if (deckId) qs.set("deck_id", deckId);
  return qs;
};
export const browse = (search: string, deckId: string, offset: number, limit = 50) => {
  const qs = browseQuery(search, deckId);
  qs.set("limit", String(limit));
  qs.set("offset", String(offset));
  return api.get<{ total: number; cards: BrowseCard[] }>(`/deck-study/browse?${qs}`);
};
export const browseIds = (search: string, deckId: string) => api.get<number[]>(`/deck-study/browse/ids?${browseQuery(search, deckId)}`);
/** Suspend, unsuspend, bury or reset chosen cards, for this learner only; Undo takes it back. */
export const bulk = (action: "suspend" | "unsuspend" | "bury" | "reset", cardIds: number[]) =>
  api.post<BulkOp>("/deck-study/bulk", { action, card_ids: cardIds, tz: tz() });

export type DayReviews = { date: string; learning: number; relearning: number; young: number; mature: number; again: number; minutes: number };
export type Stats = {
  today: { cards: number; minutes: number; retention: number | null }; streak: number; days_studied: number;
  reviews_per_day: DayReviews[]; retention: RetentionRow[]; forecast: { date: string; due: number }[];
  counts: Record<string, number> & { total: number }; intervals: { label: string; cards: number }[]; calendar: { date: string; count: number }[];
};
export const stats = (deckId: string, days: number) => {
  const qs = new URLSearchParams({ days: String(days), tz: String(tz()) });
  if (deckId) qs.set("deck_id", deckId);
  return api.get<Stats>(`/deck-study/stats?${qs}`);
};

export const studyCopy = () => api.get<Copy>("/deck-study/copy");

export type Presets = { presets: Preset[]; decks: Record<string, DeckSettings>; current: StudyConfig; can_edit_site: boolean };
export const presets = () => api.get<Presets>("/deck-study/presets");
export const savePreset = (name: string) => api.post<Preset>("/deck-study/presets", { name });
export const deletePreset = (id: number) => api.del(`/deck-study/presets/${id}`);
export const applyPreset = (id: number) => api.post(`/deck-study/presets/${id}/apply`);
