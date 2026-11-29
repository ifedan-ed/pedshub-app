// PedsHub's own sign-in, in the app (the Go server's /auth/signin/*, on
// Zitadel; pedshub-go docs/signin.md): the same steps as the website's, by
// the same API, with the app's "app": true so the server answers with a
// refresh token for this phone as well. No browser sheet, no redirect.
//
// The pure parts are here, apart from the screens, so tests can hold them:
// what each answer means for the screen, what a refusal says, and how a
// scanned or typed QR sign-in code is read.
import { ApiError } from "./api";

/** Where this phone's sign-ins are listed (Settings → Where you're signed in);
 * `os` is Platform.OS. */
export function deviceLabel(os: string): string {
  return os === "ios" ? "PedsHub for iPhone" : os === "android" ? "PedsHub for Android" : "PedsHub app";
}

export type Tokens = { access: string; refresh: string };

export type Answer = {
  status: "started" | "signed_in" | "second_step" | "setup_second_step" | "code_sent" | "deletion_pending";
  flow?: string;
  methods?: string[];
  token?: { access_token: string; refresh_token: string | null };
  /** With signed_in: this phone's new known-device token (lib/knownDevice),
   * sent back with the next start. */
  known_device?: string;
  /** With deletion_pending: when the account is due to be deleted (UTC, ISO). */
  deletion_due?: string;
};

export type Screen =
  | { name: "done"; tokens: Tokens }
  | { name: "second"; methods: string[] }
  | { name: "setup" }
  | { name: "code" }
  | { name: "keep"; due: string }
  | { name: "password" };

/** What the screen shows after an answer. An app sign-in always gets a
 * refresh token; one without is a server fault, said rather than kept. */
export function screenFor(a: Answer): Screen {
  switch (a.status) {
    case "signed_in":
      if (!a.token?.access_token || !a.token.refresh_token) throw new ApiError(500, "Sign-in didn't finish; try again");
      return { name: "done", tokens: { access: a.token.access_token, refresh: a.token.refresh_token } };
    case "second_step":
      return { name: "second", methods: a.methods || [] };
    case "setup_second_step":
      return { name: "setup" };
    case "code_sent":
      return { name: "code" };
    // The account is due to be deleted (pedshub-go docs/signin.md "Deleting
    // your account"): "Keep it?" before anything is signed in.
    case "deletion_pending":
      if (!a.deletion_due) throw new ApiError(500, "Sign-in didn't finish; try again");
      return { name: "keep", due: a.deletion_due };
    default:
      return { name: "password" };
  }
}

/** The server's refusal, `{ reason, message }`, from its JSON. */
export function refusalOf(status: number, data: any): { reason: string; message: string } {
  const d = data?.detail;
  if (d && typeof d === "object" && typeof d.message === "string") return { reason: d.reason || "", message: d.message };
  if (typeof d === "string" && d) return { reason: "", message: d };
  return { reason: "", message: status === 429 ? "Too many attempts. Try again in a minute." : "Sign-in failed; try again" };
}

/** A refusal as thrown: an ApiError with the reason kept. */
export class SignInError extends ApiError {
  reason: string;
  constructor(status: number, reason: string, message: string) {
    super(status, message);
    this.reason = reason;
  }
}

export type Join = "open" | "invitation" | "closed";

/** Whether the server has PedsHub's own sign-in: its answer to
 * /auth/signin/config, with who may join and the ways in the administrator
 * offers (Settings > Site policy); a 404 is a server without the route (no).
 * Anything else failing is thrown: the screen says PedsHub could not be
 * reached. */
export async function ownSignIn(server: string): Promise<false | { join: Join; methods: string[] }> {
  const res = await fetch(`${server}/api/v1/auth/signin/config`);
  if (res.status === 404) return false;
  if (!res.ok) throw new ApiError(res.status, "PedsHub could not be reached");
  const data = await res.json();
  if (data?.enabled !== true) return false;
  const join: Join = data.join === "open" || data.join === "closed" ? data.join : "invitation";
  return { join, methods: Array.isArray(data.methods) ? data.methods : [] };
}

/** POST to the sign-in API, signed out. */
export async function post<T>(server: string, path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${server}/api/v1${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new SignInError(0, "offline", "PedsHub could not be reached. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const r = refusalOf(res.status, data);
    throw new SignInError(res.status, r.reason, r.message);
  }
  return data as T;
}

/** The QR sign-in code in what the camera read (`<server>/qr#ABCD2345`) or
 * what the person typed (`abcd-2345`); null when it is neither. Only this
 * app's own server's links are read: a QR pointing anywhere else is not a
 * PedsHub sign-in. */
export function qrCodeFrom(text: string, server: string): string | null {
  let t = String(text || "").trim();
  if (/^https?:\/\//i.test(t)) {
    const prefix = `${server.replace(/\/+$/, "")}/qr#`;
    if (!t.toLowerCase().startsWith(prefix.toLowerCase())) return null;
    t = t.slice(prefix.length);
  }
  const code = t.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(code) ? code : null;
}

/** The authenticator-app key in groups of four, as people copy it by hand. */
export function groupedKey(secret: string): string {
  return (secret.match(/.{1,4}/g) || []).join(" ");
}
