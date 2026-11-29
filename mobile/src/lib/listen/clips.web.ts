// Listen's clips in the app's web build, as the website has them
// (ListenPlayer.jsx `pieceOf`): each fetched with the sign-in token, kept in
// memory as a Blob and played from an object URL, let go when Listen stops.
// No cache directory and nothing kept between listenings: the browser's own
// HTTP cache keeps the clips (the server sends them `immutable`).
import { apiHeaders, renewToken, serverUrl } from "../api";

let urls: string[] = [];
const made = new Map<string, Promise<string>>();

export function clipFile(key: string, url: string): Promise<string> {
  if (!made.has(key)) {
    const job = (async () => {
      const address = `${serverUrl()}/api/v1${url}`;
      let res = await fetch(address, { headers: apiHeaders(address) });
      // Refused for the sign-in: the token renewed once, then asked again.
      if (res.status === 401 && (await renewToken())) res = await fetch(address, { headers: apiHeaders(address) });
      if (!res.ok) throw new Error(`Unable to download a file: response has status ${res.status}`);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      urls.push(objectUrl);
      return objectUrl;
    })();
    made.set(key, job);
    job.catch(() => made.delete(key));
  }
  return made.get(key)!;
}

export function forgetClip(key: string, _contentType?: string | null) {
  made.delete(key);
}

/** Nothing on disk to prune in a browser. */
export function pruneClips() {
  return 0;
}

export function wipeClips() {
  releaseClips();
}

/** Listen stopped: the browser has its memory back. */
export function releaseClips() {
  urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* gone */ } });
  urls = [];
  made.clear();
}
