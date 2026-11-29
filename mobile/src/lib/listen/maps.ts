// The maps of the sections being listened to (`/listen/.../map`), shared by
// the player (how long a section is, where a time falls) and the read-along
// (which words to light up): the website's listenMaps.js, on the app's API
// client. Fetched once per section per listening, and updated in place when
// a piece's timings arrive, which tells whoever is subscribed.
//
// A map is text only, so asking for one never makes audio or costs anything.
import { api } from "../api";
import type { MapPiece, SectionMap } from "./readAlong";

type Job = Promise<SectionMap | null> & { value?: SectionMap };

const maps = new Map<string, Job>();
const listeners = new Set<() => void>();
// Timings that arrived before their section's map did.
const patches = new Map<string, Record<number, Partial<MapPiece>>>();

const keyOf = (articleId: number, sectionId: string) => `${articleId}:${sectionId}`;

const usable = (data: unknown): data is SectionMap =>
  !!data && typeof data === "object" && Array.isArray((data as SectionMap).pieces);

/** The section's map, fetched once; null when it could not be had. */
export function loadMap(articleId: number, sectionId: string): Promise<SectionMap | null> {
  const key = keyOf(articleId, sectionId);
  if (!maps.has(key)) {
    const job: Job = api.get<SectionMap>(`/listen/articles/${articleId}/sections/${encodeURIComponent(sectionId)}/map`)
      .then((data) => {
        if (!usable(data)) return null;
        Object.entries(patches.get(key) || {}).forEach(([index, changes]) => {
          const piece = data.pieces[Number(index)];
          if (piece) Object.assign(piece, changes);
        });
        patches.delete(key);
        const done: Job = Promise.resolve(data);
        done.value = data;
        maps.set(key, done);
        notify();
        return data;
      })
      .catch(() => { maps.delete(key); return null; });
    maps.set(key, job);
  }
  return maps.get(key)!;
}

/** The map if it is already here, without asking. */
export function mapNow(articleId: number, sectionId: string): SectionMap | null {
  return maps.get(keyOf(articleId, sectionId))?.value || null;
}

/** A piece's timings, or its made-ness, arrived: kept, and everyone told. */
export function updatePiece(articleId: number, sectionId: string, index: number, changes: Partial<MapPiece>) {
  const map = mapNow(articleId, sectionId);
  const piece = map?.pieces?.[index];
  if (!piece) {
    const key = keyOf(articleId, sectionId);
    const had = patches.get(key) || {};
    patches.set(key, { ...had, [index]: { ...(had[index] || {}), ...changes } });
    return;
  }
  Object.assign(piece, changes);
  notify();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function notify() {
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener's own problem */ } });
}

/** At each start of Listen (an article edited since the last listen reads
 * its new words), and for tests. */
export function resetMaps() {
  maps.clear();
  patches.clear();
}
