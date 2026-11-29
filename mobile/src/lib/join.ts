// Creating a PedsHub account in the app (pedshub-go docs/signin.md, "Creating
// an account"; the website's frontend/src/pages/JoinPage.jsx): the email, the
// code that confirms it, then the name and, if wanted, a password, then
// signed in on this phone. The same API as the website's page, with the
// app's "app": true so the server answers with a refresh token for this
// phone, as a sign-in does (lib/signin.ts).
//
// The pure parts are here, apart from the screen, so tests can hold them:
// what the server's settings allow, what each answer means for the screen,
// and what the details step says and refuses before asking the server.
import { ApiError } from "./api";
import { screenFor, type Answer, type Tokens } from "./signin";

/** What the join screen needs of /auth/signin/config: whether the server has
 * PedsHub's own sign-in, who may join (the administrator's "New accounts",
 * Settings > Site policy) and the shortest password it takes (its
 * password_rules; null when the server could not read them, and then the
 * server says it at the last step). */
export type JoinSettings = { enabled: boolean; join: "open" | "invitation" | "closed"; minLength: number | null };

export async function joinSettings(server: string): Promise<JoinSettings> {
  const res = await fetch(`${server}/api/v1/auth/signin/config`);
  if (res.status === 404) return { enabled: false, join: "closed", minLength: null };
  if (!res.ok) throw new ApiError(res.status, "PedsHub could not be reached");
  const data = await res.json();
  const join = data?.join === "open" || data?.join === "closed" ? data.join : "invitation";
  const min = data?.password_rules?.min_length;
  return { enabled: data?.enabled === true, join, minLength: typeof min === "number" && min > 0 ? min : null };
}

/** What the screen says instead of the email step when this server's
 * settings don't let anyone join from the app: null when they do. An
 * invitation is a link opened on the website (its part after "#"), which
 * the app never has, so invitation-only reads as the website's page reads
 * without one. */
export function joinBlocked(s: JoinSettings): string | null {
  if (!s.enabled) return "Sign-in is not set up on this server yet.";
  if (s.join === "closed") return "New accounts aren't being made on this site right now.";
  if (s.join === "invitation") return "Joining PedsHub is by invitation: open the link you were sent.";
  return null;
}

export type JoinScreen = { name: "done"; tokens: Tokens } | { name: "details" } | { name: "setup" } | { name: "code" };

/** What the screen shows after an answer: the code step, the details step,
 * setting up an authenticator app (only when the server asks it of
 * everyone), or signed in. */
export function joinScreenFor(a: Answer | { status: "details_needed"; flow?: string }): JoinScreen {
  if (a.status === "details_needed") return { name: "details" };
  const s = screenFor(a as Answer);
  if (s.name === "done" || s.name === "setup" || s.name === "code") return s;
  throw new ApiError(500, "Something went wrong. Try again.");
}

/** The line under the password: the server's shortest length, then the
 * choice of no password. */
export function passwordHint(minLength: number | null): string {
  return `${minLength ? `At least ${minLength} characters. ` : ""}Or leave it empty and sign in with emailed codes.`;
}

/** What is wrong with the details before they are sent, in the server's and
 * the website's words; null when nothing is. An empty password is a choice
 * (codes only), not a fault. */
export function detailsProblem(password: string, again: string, minLength: number | null): string | null {
  if (!password) return null;
  if (minLength && [...password].length < minLength) return `Your password needs at least ${minLength} characters.`;
  if (password !== again) return "The two passwords are not the same.";
  return null;
}
