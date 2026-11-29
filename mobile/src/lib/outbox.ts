// Changes made on this phone, kept until the server has them: answers,
// card ratings, saved questions, "read" marks, where you are in a session.
// Each is sent at once when online; offline (or on a dropped connection)
// it waits here, on the phone, and the queue is sent in order as soon as
// the connection is back — before anything is refreshed, so what the
// server says afterwards already includes it.
import AsyncStorage from "@react-native-async-storage/async-storage";

import { api, ApiError } from "./api";
import { isOnline, onOnlineChange } from "./net";

type Item = { id: string; method: "POST" | "PUT" | "DELETE"; path: string; body?: unknown; headers?: Record<string, string>; key?: string; at: number };

const KEY = "ph:outbox";
let items: Item[] = [];
let loaded = false;
let flushing: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let backoff = 2000;
const listeners = new Set<() => void>();
const afterSync = new Set<() => void>();
// While the app is open: who wants the server's answer to a change, and who
// is waiting for an attempt at one to finish.
type Reply = (data: unknown, error?: ApiError) => void;
const replies = new Map<string, Reply>();
/** A change the server refused for good, kept to be told: what it was and the
 * server's reason. Nobody else was told: a refused change used to be dropped
 * without a word (docs/limits.md). The SyncBar says each one until dismissed. */
export type Refusal = { what: string; why: string; at: number };
let refusals: Refusal[] = [];

/** What a change was, in the words of the screen that made it. */
export function describe(method: Item["method"], path: string): string {
  if (/^\/attempts\/\d+\/answer\//.test(path) || (method === "DELETE" && /^\/attempts\/\d+\/answer/.test(path))) return "Taking back an answer";
  if (/^\/attempts\/\d+\/answer/.test(path)) return "An answer";
  if (/^\/attempts\/\d+\/submit/.test(path)) return "Handing in a block";
  if (path.startsWith("/attempts/progress")) return "Where you are in a session";
  if (path.startsWith("/favorites")) return method === "DELETE" ? "Unsaving a question" : "Saving a question";
  if (/^\/articles\/\d+\/read/.test(path)) return "Marking an article read";
  if (/^\/flashcards\/cards\/\d+\/review/.test(path)) return "A card rating";
  return "A change";
}
const tried = new Map<string, (() => void)[]>();
let current: string | null = null;

async function load() {
  if (loaded) return;
  try { items = JSON.parse((await AsyncStorage.getItem(KEY)) || "[]"); } catch { items = []; }
  loaded = true;
}

async function persist() {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage full: still in memory */ }
  listeners.forEach((l) => l());
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Send a change now, or keep it for later. `key` replaces an older change
 * with the same key that hasn't gone yet (where you are in a session). */
export async function send(method: Item["method"], path: string, body?: unknown, opts: { key?: string; headers?: Record<string, string> } = {}) {
  await load();
  if (opts.key) items = items.filter((i) => i.key !== opts.key);
  items.push({ id: newId(), method, path, body, headers: opts.headers, key: opts.key, at: Date.now() });
  await persist();
  return flush();
}

/** Queue a change under the caller's own id (a card rating's client_id) and
 * hear the server's answer, or the refusal that dropped it, while the app is
 * open. The change itself is kept on the phone like any other. Queued again
 * under an id that is still waiting, it is not queued twice: the caller just
 * hears the answer (an exam handed in when the connection is back, asked for
 * again by a screen opened since). */
export async function enqueue(id: string, method: Item["method"], path: string, body: unknown, onReply?: Reply) {
  if (onReply) replies.set(id, onReply);
  await load();
  if (!items.some((i) => i.id === id)) {
    items.push({ id, method, path, body, at: Date.now() });
    await persist();
  }
  flush();
}

/** Take back a change that has not gone yet: true if it was still waiting
 * (and now never will be), false if it is on its way or already there. */
export async function withdraw(id: string): Promise<boolean> {
  await load();
  if (current === id || !items.some((i) => i.id === id)) return false;
  items = items.filter((i) => i.id !== id);
  replies.delete(id);
  await persist();
  return true;
}

/** Whether this change is being sent right now. */
export function sending(id: string): boolean {
  return current === id;
}

/** Resolves when the attempt now under way at this change ends, sent or not. */
export function attempted(id: string): Promise<void> {
  if (current !== id) return Promise.resolve();
  return new Promise((resolve) => tried.set(id, [...(tried.get(id) || []), resolve]));
}

function attemptDone(id: string) {
  current = null;
  tried.get(id)?.forEach((fn) => fn());
  tried.delete(id);
}

/** Send what's waiting, in order. Stops at the first one that can't go yet
 * (no connection, server trouble) and leaves it and the rest for later; a
 * change the server refuses for good (the question left the session) is dropped. */
export function flush(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    await load();
    let sent = 0;
    let stuck = false;
    while (items.length && isOnline()) {
      const it = items[0];
      current = it.id;
      let data: unknown = null;
      let refused: ApiError | undefined;
      try {
        if (it.method === "POST") data = await api.post(it.path, it.body ?? {}, it.headers);
        else if (it.method === "PUT") data = await api.put(it.path, it.body ?? {});
        else data = await api.del(it.path);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        // Wait and try again later on: no answer (0), 401, 408, 429 or any 5xx.
        // Any other status is a refusal for good: the change ends, whoever
        // asked is given the error, and if nobody asked it is kept in
        // `refusals` for the SyncBar to say. docs/limits.md (the app).
        if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) { attemptDone(it.id); stuck = true; break; }
        refused = e instanceof ApiError ? e : new ApiError(status, String(e));
      }
      items = items.filter((i) => i.id !== it.id);
      sent += 1;
      const reply = replies.get(it.id);
      replies.delete(it.id);
      // Refused with nobody listening for the answer: kept to be told.
      if (refused && !reply) refusals = [...refusals, { what: describe(it.method, it.path), why: refused.message, at: Date.now() }];
      await persist();
      attemptDone(it.id);
      reply?.(data, refused);
    }
    if (sent && !items.length) afterSync.forEach((fn) => fn());
    // Online but the send failed (a connection that has just come back, a
    // busy server): try again shortly, waiting longer each time, up to a minute.
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (stuck && isOnline()) {
      retryTimer = setTimeout(() => { retryTimer = null; flush(); }, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    } else {
      backoff = 2000;
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Drop everything waiting: on signing out, what is still here belongs to the
 * person leaving, and would otherwise go under whoever signs in next. Returns
 * how many changes were dropped, so the person can be told. */
export async function clear(): Promise<number> {
  await load();
  const dropped = items.length;
  items = [];
  refusals = [];
  replies.clear();
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  backoff = 2000;
  await persist();
  return dropped;
}

export function pending(): number {
  return items.length;
}

/** Changes the server refused for good, since they were last dismissed. */
export function refused(): Refusal[] {
  return refusals;
}

/** The refusals have been read. */
export function dismissRefused() {
  refusals = [];
  listeners.forEach((l) => l());
}

/** Whether anything for this path is still on the phone (a card's ratings). */
export function waitingFor(path: string): boolean {
  return items.some((i) => i.path === path);
}

/** Whether this change is still on the phone. */
export function waiting(id: string): boolean {
  return items.some((i) => i.id === id);
}

export function onChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called once everything waiting has reached the server. */
export function onSynced(fn: () => void): () => void {
  afterSync.add(fn);
  return () => afterSync.delete(fn);
}

// Back online: send what's waiting first.
onOnlineChange(() => { if (isOnline()) flush(); });
load().then(() => { listeners.forEach((l) => l()); flush(); });
