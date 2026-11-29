// AI Mode's chats grouped as the Tools assistant groups its chats (ped-ai
// public/js/assistant/chatGroups.js), and as the website groups AI Mode's
// (frontend/src/utils/chatGroups.js), so a chat sits under the same heading
// everywhere: Pinned first, then Today, Yesterday, Previous 3 days,
// Previous 7 days, Previous 30 days, then one group per calendar month (with
// the year once it is not this one). Search keeps the groups.

export type AiThread = { id: number; title: string; updated_at: string | null; pinned_at?: string | null; message_count: number };
export type ChatGroup = { key: string; label: string; order: number; threads: AiThread[] };

const DAY = 86_400_000;
export const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

/** The API's times are UTC without a zone; read as such (a zoneless string would be read as local time). */
export function asTime(v: string | null | undefined): number | null {
  if (!v) return null;
  const ms = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v}Z`);
  return Number.isNaN(ms) ? null : ms;
}

const startOfDay = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** A chat's date group, in whole local days (last night is yesterday). No time: one made a moment ago, today's. */
export function dateGroup(at: number | null, now = Date.now()): Omit<ChatGroup, "threads"> {
  if (at == null) return { key: "today", label: "Today", order: 0 };
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return { key: "today", label: "Today", order: 0 };
  if (days === 1) return { key: "yesterday", label: "Yesterday", order: 1 };
  if (days <= 3) return { key: "d3", label: "Previous 3 days", order: 2 };
  if (days <= 7) return { key: "d7", label: "Previous 7 days", order: 3 };
  if (days <= 30) return { key: "d30", label: "Previous 30 days", order: 4 };
  const when = new Date(at);
  const year = when.getFullYear();
  return {
    key: `m${year}-${when.getMonth()}`,
    label: MONTHS[when.getMonth()] + (year === new Date(now).getFullYear() ? "" : ` ${year}`),
    // Newer months first, always after the relative groups.
    order: 100 + (9999 - year) * 12 + (11 - when.getMonth()),
  };
}

/** The groups with chats in them, in order, each keeping the list's order. */
export function groupThreads(threads: AiThread[], now = Date.now()): ChatGroup[] {
  const byKey = new Map<string, ChatGroup>();
  for (const t of threads) {
    const g = t.pinned_at ? { key: "pinned", label: "Pinned", order: -1 } : dateGroup(asTime(t.updated_at), now);
    if (!byKey.has(g.key)) byKey.set(g.key, { ...g, threads: [] });
    byKey.get(g.key)!.threads.push(t);
  }
  return [...byKey.values()].sort((a, b) => a.order - b.order);
}

/** The server's order (GET /ai/conversations): pinned first, the latest pin on top, then the latest used. */
export function sortThreads(threads: AiThread[]): AiThread[] {
  const at = (v?: string | null) => asTime(v) ?? Number.MAX_SAFE_INTEGER;
  return [...threads].sort((a, b) => {
    if (!!a.pinned_at !== !!b.pinned_at) return a.pinned_at ? -1 : 1;
    if (a.pinned_at && b.pinned_at && a.pinned_at !== b.pinned_at) return at(b.pinned_at) - at(a.pinned_at);
    return at(b.updated_at) - at(a.updated_at) || b.id - a.id;
  });
}

/** Chats whose title holds the words, any case; every chat for none. The list comes whole, so this is on the phone. */
export function searchThreads(threads: AiThread[], query: string): AiThread[] {
  const q = query.trim().toLowerCase();
  if (!q) return threads;
  return threads.filter((t) => String(t.title || "").toLowerCase().includes(q));
}
