// Where Listen's clips are kept on the phone: each piece's audio, downloaded
// once into the cache directory as `listen/<key>.<ext>` and played from
// there (lib/listen/clips.ts gives this the real file system; tests a fake
// one). The website fetches each clip as a blob with the sign-in token; a
// file does the same for a native player, which then never needs the token,
// plays the queue gaplessly, and keeps playing what it has when the
// connection drops.
//
// The key is a hash of the words, voice and model (the server's
// article_speech.clip_key), so a file never goes stale: the server sends the
// clip as `immutable`, and a file already here is used as it is.
//
// Caps and timers (docs/limits.md, "App"):
// - CLIP_CACHE_BYTES (200 MB): when a listening starts, the oldest files (by
//   when they were downloaded) are deleted until the rest fit.
// - Signing out deletes every one (wipe).
// - The phone may also clear its cache directory whenever it likes; a clip
//   gone is simply downloaded again.
// - A download refused with 401 renews the sign-in token once and tries again.

export const CLIP_CACHE_BYTES = 200 * 1024 * 1024;

export type ClipEntry = { name: string; size: number; modified: number };

/** The few file operations the store needs, over the cache's `listen` directory. */
export type ClipFs = {
  ensureDir(): void;
  exists(name: string): boolean;
  uri(name: string): string;
  /** Download `url` to `name`; rejects with the HTTP status in its message on a refusal. */
  download(url: string, name: string, headers: Record<string, string>): Promise<void>;
  move(from: string, to: string): void;
  remove(name: string): void;
  list(): ClipEntry[];
  removeAll(): void;
};

export type ClipStoreDeps = {
  fs: ClipFs;
  /** This server's address, e.g. https://pedshub.com. */
  server: () => string;
  /** The token header for a URL of this server's API, {} for any other. */
  headers: (url: string) => Record<string, string>;
  /** Renew the sign-in token after a 401; true when there is a new one. */
  renew: () => Promise<boolean>;
  cap?: number;
};

/** The file extension for a clip's content type: a native player goes by it. */
export function extensionFor(contentType: string | null | undefined): string {
  const type = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (type === "audio/wav" || type === "audio/x-wav" || type === "audio/wave") return "wav";
  if (type === "audio/mp4" || type === "audio/aac" || type === "audio/x-m4a" || type === "audio/m4a") return "m4a";
  if (type === "audio/flac" || type === "audio/x-flac") return "flac";
  if (type === "audio/ogg" || type === "audio/opus") return "ogg";
  // audio/mpeg (Deepgram's voices), and anything unnamed.
  return "mp3";
}

/** Whether a failed download was the server refusing the sign-in (401). */
export const refusedSignIn = (error: unknown) => /\b401\b/.test(String((error as Error)?.message || error || ""));

const safeKey = (key: string) => String(key).replace(/[^A-Za-z0-9_-]/g, "");

export function createClipStore(deps: ClipStoreDeps) {
  const cap = deps.cap ?? CLIP_CACHE_BYTES;
  const pending = new Map<string, Promise<string>>();

  /** The clip's file, downloaded if it is not here yet: its uri. */
  function clipFile(key: string, url: string, contentType?: string | null): Promise<string> {
    const name = `${safeKey(key)}.${extensionFor(contentType)}`;
    if (!pending.has(name)) {
      const job = (async () => {
        deps.fs.ensureDir();
        if (deps.fs.exists(name)) return deps.fs.uri(name);
        const address = `${deps.server()}/api/v1${url}`;
        // Downloaded under another name and moved into place when whole: a
        // download cut off half-way (Android writes as it goes) must never
        // be taken for the clip next time.
        const part = `${name}.part`;
        const fetchOnce = () => deps.fs.download(address, part, deps.headers(address));
        try {
          await fetchOnce();
        } catch (error) {
          try { deps.fs.remove(part); } catch { /* not there */ }
          if (!refusedSignIn(error) || !(await deps.renew())) throw error;
          await fetchOnce();
        }
        if (deps.fs.exists(name)) deps.fs.remove(name);
        deps.fs.move(part, name);
        return deps.fs.uri(name);
      })();
      pending.set(name, job);
      // Forgotten either way: a failure is asked again on Try again, and a
      // file made is found on disk next time.
      job.then(() => pending.delete(name), () => pending.delete(name));
    }
    return pending.get(name)!;
  }

  /** A clip the player could not play: deleted, so Try again downloads it afresh. */
  function forgetClip(key: string, contentType?: string | null) {
    try { deps.fs.remove(`${safeKey(key)}.${extensionFor(contentType)}`); } catch { /* not there */ }
  }

  /** The oldest clips deleted until the rest fit under the cap. */
  function pruneClips(): number {
    let removed = 0;
    try {
      deps.fs.ensureDir();
      const files = deps.fs.list().slice().sort((a, b) => a.modified - b.modified);
      let total = files.reduce((sum, f) => sum + (f.size || 0), 0);
      for (const file of files) {
        if (total <= cap) break;
        try { deps.fs.remove(file.name); removed += 1; } catch { /* in use, or gone */ }
        total -= file.size || 0;
      }
    } catch { /* no cache directory: nothing to prune */ }
    return removed;
  }

  /** Every clip deleted (sign-out). */
  function wipeClips() {
    pending.clear();
    try { deps.fs.removeAll(); } catch { /* nothing there */ }
  }

  return { clipFile, forgetClip, pruneClips, wipeClips };
}
