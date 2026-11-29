// Recent searches, kept with the account on the server (GET/POST/DELETE
// /me/search-history; pedshub-go docs/search-history.md), so the app and the
// website show one list, Clear clears it everywhere, and it goes with the
// account.
//
// The server is the only store: nothing is kept on the phone and there is no
// fallback to it. When the list can't be read, the screen shows none.
//
// The one thing the phone still holds is the list it kept before this
// (AsyncStorage "pedshub.searchHistory"). It is moved up once: if the
// account's list is empty, the phone's is sent (oldest first, so the order
// survives), and then the phone's copy is removed either way. If the move
// fails, the copy stays and the move is tried again next time; the copy itself
// is never shown.
import { api } from "./api";

// Each call names its path in full (not a constant), so tests/api-contract
// finds it in the source.

export type Search = { id: number; query: string };
type List = { searches: Search[] };

/** Where the phone kept its old list: AsyncStorage (passed in by the screen,
 * so this file has no native module and the tests can run it). */
export type OldStore = {
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<void>;
};

export const OLD_KEY = "pedshub.searchHistory";
// The server's rule (2 to 200 characters, trimmed); an old entry outside it
// would only be refused, so it is not sent.
export const fits = (q: unknown): q is string => typeof q === "string" && q.trim().length >= 2 && q.trim().length <= 200;

let moving: Promise<void> | null = null;

// The list out of an answer; anything else is a failure, not an empty list.
function searchesOf(data: unknown): Search[] {
  const list = (data as Partial<List> | null)?.searches;
  if (!Array.isArray(list)) throw new Error("Recent searches: not a list");
  return list;
}

async function moveFromPhone(old: OldStore): Promise<void> {
  const saved = await old.getItem(OLD_KEY);
  if (saved === null) return;
  let words: string[] = [];
  try { const v = JSON.parse(saved); if (Array.isArray(v)) words = v.filter(fits); } catch { /* unreadable: nothing to send */ }
  if (words.length) {
    const now = searchesOf(await api.get<List>("/me/search-history"));
    // One at a time, oldest first: each lands on top, so the newest ends first.
    if (!now.length) for (const q of [...words].reverse()) await api.post<List>("/me/search-history", { query: q });
  }
  await old.removeItem(OLD_KEY);
}

/** The move, once while the app runs; a failed one is tried again next time. */
function moved(old: OldStore): Promise<void> {
  if (!moving) moving = moveFromPhone(old).catch(() => { moving = null; });
  return moving;
}

/** The account's searches, most recent first. Rejects on failure. */
export async function listSearches(old: OldStore): Promise<Search[]> {
  await moved(old);
  return searchesOf(await api.get<List>("/me/search-history"));
}

/** Records a search that found something; the list as it now is. */
export async function addSearch(query: string, old: OldStore): Promise<Search[]> {
  await moved(old);
  return searchesOf(await api.post<List>("/me/search-history", { query: query.trim() }));
}

/** Takes one off the list (everywhere). */
export async function removeSearch(id: number): Promise<void> {
  await api.del(`/me/search-history/${id}`);
}

/** Clears the list (everywhere). */
export async function clearSearches(): Promise<void> {
  await api.del("/me/search-history");
}

/** For tests: forget that the move ran. */
export function resetMove() { moving = null; }
