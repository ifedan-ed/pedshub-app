// The PedsHub API (/api/v1) with this phone's tokens. The access token lasts a
// day and only the refresh token makes another; the refresh token is spent
// on each use and replaced (a spent one replayed ends the whole sign-in), so
// only one refresh runs at a time.

export class ApiError extends Error {
  /** The server's reason for a refusal ({ detail: { reason, message } }),
   * as the sign-in settings answer: "reauth", "wrong_password", … */
  reason: string;
  constructor(public status: number, message: string, reason = "") {
    super(message);
    this.reason = reason;
  }
}

type Tokens = { access: string; refresh: string };
/** A refresh: done, over (the server says this sign-in has ended), or failed
 * for now (no connection, a busy server, too many at once). */
type Refreshed = "ok" | "over" | "failed";

let server = "";
let tokens: Tokens = { access: "", refresh: "" };
let saveTokens: ((t: Tokens) => void) | null = null;
let onSignedOut: (() => void) | null = null;
let refreshing: Promise<Refreshed> | null = null;

export function configure(nextServer: string, next: Tokens, save: (t: Tokens) => void, signedOut: () => void) {
  server = nextServer.replace(/\/+$/, "");
  tokens = next;
  saveTokens = save;
  onSignedOut = signedOut;
}

export function serverUrl() {
  return server;
}

function authHeaders(): Record<string, string> {
  return tokens.access ? { Authorization: `Bearer ${tokens.access}` } : {};
}

/** The token for a picture, only when the picture is this server's own
 * (/uploads): a picture in a card, a question or an answer can point at any
 * site, and that site would be handed the token. Others load without it. */
export function pictureHeaders(uri?: string | null): Record<string, string> {
  return uri && uri.startsWith(`${server}/uploads/`) ? authHeaders() : {};
}

/** The token for a request made outside `call` (a Listen clip downloaded to a
 * file, lib/listen/clips.ts), only when it goes to this server's own API:
 * never handed to another site. */
export function apiHeaders(url?: string | null): Record<string, string> {
  return url && url.startsWith(`${server}/api/v1/`) ? authHeaders() : {};
}

export function currentRefreshToken() {
  return tokens.refresh;
}

function setTokens(next: Tokens) {
  tokens = next;
  saveTokens?.(next);
}

/** A new access token for this same sign-in, from the server (confirming
 * it's you, an email change): kept with the refresh token as it is. */
export function replaceAccessToken(access: string) {
  if (access) setTokens({ ...tokens, access });
}

/** A failed refresh is tried once more after this, inside the server's 30
 * seconds in which a refresh token spent again (its reply lost on the way)
 * still gets the same new pair. */
const REFRESH_RETRY_MS = 3000;

/** Spend the refresh token for a new pair. Only the server's 400 or 401 ends
 * the sign-in: a dropped connection or a 5xx/429 once threw away a refresh
 * token that was still good, and the person had to sign in again. */
async function refreshTokens(): Promise<Refreshed> {
  if (!tokens.refresh) return "over";
  if (!refreshing) {
    refreshing = (async () => {
      const spent = tokens.refresh;
      try {
        const first = await refreshOnce(spent);
        if (first !== "failed" || tokens.refresh !== spent) return first;
        await new Promise((resolve) => setTimeout(resolve, REFRESH_RETRY_MS));
        return tokens.refresh === spent ? await refreshOnce(spent) : "failed";
      } finally {
        setTimeout(() => { refreshing = null; }, 0);
      }
    })();
  }
  return refreshing;
}

async function refreshOnce(refresh: string): Promise<Refreshed> {
  let res: Response;
  try {
    res = await fetch(`${server}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
  } catch {
    return "failed";
  }
  if (res.status === 400 || res.status === 401) return "over";
  if (!res.ok) return "failed";
  const data = await res.json().catch(() => null);
  if (!data?.access_token) return "failed";
  // Signed out (or in as somebody else) while this was on its way: the new
  // pair belongs to a sign-in that has ended.
  if (tokens.refresh !== refresh) return "failed";
  setTokens({ access: data.access_token, refresh: data.refresh_token || refresh });
  return "ok";
}

/** The sign-in a request went with has ended: signed out, unless the phone
 * has already moved on (signed out, or in as somebody else). */
function signedOutFrom(access: string) {
  if (tokens.access === access) onSignedOut?.();
}

/** After a 401 to a request made outside `call` (a Listen clip download):
 * the pair refreshed once, as `call` does. True when there is a new token to
 * try again with; a sign-in the server has ended signs out, as in `call`. */
export async function renewToken(): Promise<boolean> {
  const sentWith = tokens.access;
  const refreshed = await refreshTokens();
  if (refreshed === "over") {
    signedOutFrom(sentWith);
    return false;
  }
  return refreshed === "ok" || (!!tokens.access && tokens.access !== sentWith);
}

/** Seconds left on the access token (its `exp`); Infinity when it can't be read. */
function secondsLeft(token: string): number {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const exp = JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4))).exp;
    return typeof exp === "number" ? exp - Date.now() / 1000 : Infinity;
  } catch {
    return Infinity;
  }
}

/** The words of a refusal the server sent (its body), as the app shows them. */
export function message(data: any, status: number): string {
  if (data?.error?.message) return String(data.error.message);
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data?.detail) && data.detail[0]?.msg) return String(data.detail[0].msg);
  return `Something went wrong (${status})`;
}

/** Asks AI Mode for figures by link only (pedshub-go docs/ai-mode.md
 * "Figures"): without it the server also sends every figure's PNGs inline,
 * for the app 1.1 as it was before this update. Sent with the thread and
 * the answers (here) and with the streamed answer (lib/aiStream.ts). */
export const FIGURE_LINKS: Record<string, string> = { "X-Figure-Links": "1" };

async function call<T>(method: string, path: string, body?: unknown, retried = false, extra?: Record<string, string>): Promise<T> {
  // The server doesn't renew an app's token as it is used (only a refresh,
  // which a signed-out phone can't have, makes another), so in its last hour
  // it is refreshed alongside this request rather than run out mid-use:
  // pictures carry it as it stands, and get no second try.
  const sentWith = tokens.access;
  const left = secondsLeft(sentWith);
  if (!retried && tokens.refresh && left > 0 && left < 3600) {
    refreshTokens().then((refreshed) => { if (refreshed === "over") signedOutFrom(sentWith); });
  }
  const headers: Record<string, string> = { ...authHeaders(), Accept: "application/json",
    ...(path.startsWith("/ai/conversations") ? FIGURE_LINKS : {}), ...(extra || {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${server}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "No connection — check your network");
  }
  // Only for the sign-in this went with: after signing out, a reply still on
  // its way once put the tokens back, and the app reopened signed in.
  const fresher = res.headers.get("x-new-token");
  if (fresher && tokens.access === sentWith) setTokens({ ...tokens, access: fresher });
  if (res.status === 401 && !retried) {
    const refreshed = await refreshTokens();
    if (refreshed === "ok") return call<T>(method, path, body, true, extra);
    if (refreshed === "over") {
      signedOutFrom(sentWith);
      throw new ApiError(401, "Signed out");
    }
    // Still signed in, only out of reach: the tokens stay, and what was
    // being sent waits like any change made offline (status 0).
    throw new ApiError(0, "Couldn't reach PedsHub — try again shortly");
  }
  let data: any = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!res.ok) throw new ApiError(res.status, message(data, res.status), typeof data?.detail?.reason === "string" ? data.detail.reason : "");
  return data as T;
}

export const api = {
  get: <T>(path: string, headers?: Record<string, string>) => call<T>("GET", path, undefined, false, headers),
  post: <T>(path: string, body: unknown = {}, headers?: Record<string, string>) => call<T>("POST", path, body, false, headers),
  put: <T>(path: string, body: unknown = {}) => call<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown = {}) => call<T>("PATCH", path, body),
  del: <T>(path: string) => call<T>("DELETE", path),
};

/** A stored picture's address; the token goes in a header (pictureHeaders).
 * `width` asks for the server's smaller copy of a photograph (256 or 640 px
 * wide); a drawing (SVG) comes as it is either way. */
export function uploadUrl(path?: string | null, attemptId?: number | null, width?: 256 | 640): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith("/uploads/") ? path : `/uploads/${path.replace(/^\/+/, "")}`;
  const query = [attemptId ? `attempt_id=${attemptId}` : "", width ? `w=${width}` : ""].filter(Boolean).join("&");
  return `${server}${clean}${query ? `${clean.includes("?") ? "&" : "?"}${query}` : ""}`;
}

/** A stored file's path as the server keeps it ("media/x.svg"), however it was
 * written ("/uploads/media/x.svg?w=256"), as the website's bareUploadPath. */
export const bareUploadPath = (value?: string | null) => String(value || "").split(/[?#]/)[0].replace(/^\/+/, "").replace(/^uploads\//, "");
