// The web build's shelf for the saved cache (lib/cachePersister): the
// browser's localStorage, one item per entry under `ph:qc:`. The web build
// exists for the browser tests (../e2e/app) only, so it is not encrypted;
// the phones use cacheShelf.ts.
import type { Shelf } from "./cachePersister";

const PREFIX = "ph:qc:";
const ls = () => globalThis.localStorage;

export const cacheShelf: Shelf = {
  async get(name) {
    try { return ls()?.getItem(PREFIX + name) ?? null; } catch { return null; }
  },
  async set(name, text) {
    ls()?.setItem(PREFIX + name, text);
  },
  async remove(name) {
    try { ls()?.removeItem(PREFIX + name); } catch { /* nothing kept */ }
  },
  async names() {
    const store = ls();
    if (!store) return [];
    const out: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  },
  async clear() {
    for (const n of await this.names()) await this.remove(n);
  },
};
