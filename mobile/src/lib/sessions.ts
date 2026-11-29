// Building a session the way the website's builder does: the same filters,
// counted by GET /questions/builder/count and made by POST /questions/builder
// with the same fields (frontend/src/pages/CustomQuizPage.jsx).
import { api } from "./api";

export type State = "all" | "unused" | "incorrect" | "bookmarked";
export type Difficulty = "" | "easy" | "medium" | "hard";

export type Filters = {
  state: State;
  difficulty: Difficulty;
  categoryIds: number[];
  tagIds: number[];
  /** Organ systems: a fact about the topic, not a keyword on the question. */
  systemIds: number[];
  articleIds: number[];
};

export type Build = Filters & {
  title: string;
  count: number;
  mode: "learning" | "timed";
  /** Minutes for an exam; null for no limit (the website's default). */
  timeLimit: number | null;
  adaptive: boolean;
};

export type Counted = { count: number; difficulties: Record<"easy" | "medium" | "hard", number> | null };

/** The query the website sends for the same filters. */
export function countQuery(f: Filters): string {
  const qs = new URLSearchParams({ state: f.state });
  if (f.difficulty) qs.append("difficulty", f.difficulty);
  f.categoryIds.forEach((id) => qs.append("category_ids", String(id)));
  f.articleIds.forEach((id) => qs.append("article_ids", String(id)));
  f.tagIds.forEach((id) => qs.append("tag_ids", String(id)));
  if (f.systemIds.length) qs.append("system_ids", f.systemIds.join(","));
  return qs.toString();
}

export async function count(f: Filters): Promise<Counted> {
  const r = await api.get<{ count: number; difficulties?: Counted["difficulties"] }>(`/questions/builder/count?${countQuery(f)}`);
  return { count: r.count, difficulties: r.difficulties || null };
}

/** What POST /questions/builder gets: the website's body, field for field,
 * less `is_shared`, which the website still sends and the server no longer
 * reads (a session is its learner's own). */
export function builderBody(b: Build, expected: number) {
  return {
    title: b.title.trim(), category_ids: b.categoryIds, state: b.state, count: b.count, expected_count: expected,
    mode: b.mode, time_limit_minutes: b.mode === "timed" && b.timeLimit ? b.timeLimit : null,
    difficulty: b.difficulty || null, algorithm: b.adaptive ? "adaptive" : "random",
    article_ids: b.articleIds, tag_ids: b.tagIds, system_ids: b.systemIds,
  };
}

/** Make the session and return its id (the player starts it). */
export async function startSession(b: Build, expected: number): Promise<number> {
  return (await api.post<{ id: number }>("/questions/builder", builderBody(b, expected))).id;
}

/** The website's default title: "Custom test from Oct 4, 9 PM". */
export function sessionTitle(kind = "Custom test", when = new Date()): string {
  const day = when.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const hour = when.toLocaleTimeString("en-US", { hour: "numeric", hour12: true });
  return `${kind} from ${day}, ${hour}`;
}

/** The one-tap sessions on Home and Study: everything of one status, 20 at a time. */
export async function quickSession(state: State, title: string, mode: "learning" | "timed" = "learning", n = 20): Promise<number> {
  const none: Filters = { state, difficulty: "", categoryIds: [], tagIds: [], systemIds: [], articleIds: [] };
  const pool = (await count(none)).count;
  if (pool === 0) throw new Error(state === "unused" ? "You've seen every question here. Try missed ones or all." : "No questions match that.");
  const take = Math.min(n, pool);
  // No limit of the app's own: the server times an exam at its pace per question, as for the website's quick sessions.
  return startSession({ ...none, title, count: take, mode, timeLimit: null, adaptive: false }, pool);
}
