// What Listen reads, and in what order, for the version on screen: the
// website's own plan (frontend/src/components/listen/listenPlan.js), kept
// the same by tests/listen-parity.test.cjs.
//
// The order the page draws: the article's summary and introduction first
// (the section the server calls `intro`), then each top-level section
// followed by the ones under it. References are not read: a list of books
// and PMIDs is for looking up, not for listening to.
import { ApiError } from "../api";

export const INTRO = "intro";

export type ListenItem = { id: string; title: string };
type ArticleLike = { title?: string | null; summary?: string | null; content?: string | null };
type SectionLike = { id: string; title?: string | null; slug?: string | null; parent_id?: string | null };

const isReferences = (sec: SectionLike) => /^references$/i.test(sec.title || "") || sec.slug === "references";

export function playOrder(article: ArticleLike | null | undefined, sections: SectionLike[] | null | undefined): ListenItem[] {
  const order: ListenItem[] = [];
  if ((article?.summary || "").trim() || (article?.content || "").trim()) {
    order.push({ id: INTRO, title: article?.title || "" });
  }
  const list = sections || [];
  const tops = list.filter((sec) => !sec.parent_id && !isReferences(sec));
  const kids = (id: string) => list.filter((sec) => sec.parent_id === id && !isReferences(sec));
  const walk = (sec: SectionLike) => {
    order.push({ id: sec.id, title: sec.title || "" });
    kids(sec.id).forEach(walk);
  };
  tops.forEach(walk);
  return order;
}

/** The copy key for a refusal: the server answers with a code
 * (`listen_off`, `listen_paused`, `listen_failed`), which the app's API
 * client carries as the error's message. There is no "busy": nobody is
 * limited in how much they listen (docs/limits.md). */
export function errorKey(error: unknown): "error_off" | "error_paused" | "error_failed" {
  const code = error instanceof ApiError ? error.message : (error as { message?: string } | null)?.message;
  if (code === "listen_off") return "error_off";
  if (code === "listen_paused") return "error_paused";
  return "error_failed";
}

/** Whether a failure was the connection, not the server: no answer at all. */
export const noAnswer = (error: unknown) => error instanceof ApiError && error.status === 0;

/** `{n}` and `{total}` in a phrase the admin wrote. */
export const fill = (template: string | null | undefined, values: Record<string, string | number>) => String(template || "")
  .replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** Where the chosen speed is kept on the phone (AsyncStorage), the
 * website's localStorage key. */
export const SPEED_KEY = "pedshub.listenSpeed";
