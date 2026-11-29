// Settings → Sign-in & security, in the app: the website's panel
// (frontend/src/components/signin/SecuritySettings.jsx) by the same API, the
// Go server's /auth/me/signin and its neighbours (pedshub-go
// internal/server/signin.go). The pure parts are here, apart from the screen,
// so tests can hold them.
//
// The server decides what a sign-in may change. Changing the email, the
// authenticator app, recovery codes or passkeys, or setting a first
// password, wants a recent sign-in (the app's token carries its sign-in time
// like a browser's). When it isn't recent the server answers "reauth", and
// the screen asks to confirm it's you right there: the password, or a code
// emailed for it (/auth/me/confirm). The server answers a token with the
// sign-in time now, and the change is made again. On an iPhone or iPad, an
// account that has a passkey is offered it first (Face ID or Touch ID on the
// phone's own passkey sheet: /auth/me/confirm/passkey); on Android the
// password or code, until passkeys are made and used in the app there. Deleting the account (at
// the foot) is the same: confirmed, then DELETE typed.
//
// Passkeys, as danitex adds them: no name asked; the passkey is named for the
// device ("iPhone", "Android phone") and can be renamed. One is added in the
// app on an iPhone, iPad or Android phone whose system makes passkeys (1.1
// carries the passkey module; pedshub.com's apple-app-site-association and
// assetlinks.json name the app). An iPhone's answer carries the origin
// https://pedshub.com; an Android phone's carries the app's own
// (android:apk-key-hash:…), which the server takes from
// SIGNIN_PASSKEY_ANDROID_ORIGINS (pedshub-go docs/signin.md).
import { SERVER } from "./server";

/** What /auth/me/signin answers. */
export type Overview = {
  name: string;
  email: string;
  email_verified: boolean;
  password: boolean;
  email_code: boolean;
  totp: boolean;
  recovery_codes: boolean;
  passkeys: { id: string; name: string; state?: string }[];
  two_step_required: boolean;
  recent_sign_in: boolean;
  password_rules?: { min_length?: number } | null;
};

/** One sign-in to the account (/auth/sessions); `current` is this phone. */
export type SessionRow = { family: string; label: string | null; started_at: string; expires_at: string; last_ip?: string | null; current?: boolean };

/** Whether a passkey can be added in the app, on this phone: an iPhone,
 * iPad or Android phone whose system makes passkeys. Anywhere else the
 * screen says to add one on pedshub.com. */
export function addsPasskeysHere(os: string, supported: boolean): boolean {
  return (os === "ios" || os === "android") && supported;
}

/** Whether "confirm it's you" offers a passkey first, on this phone: an
 * iPhone or iPad whose system uses passkeys (its answer's origin is
 * https://pedshub.com, as at sign-in), for an account that has one. */
export function confirmsWithPasskeyHere(os: string, supported: boolean, passkeys: number): boolean {
  return os === "ios" && supported && passkeys > 0;
}

/** The name a passkey made in the app gets, as danitex names one: the
 * device it is made on. Its owner can rename it. */
export function appPasskeyName(os: string, isPad: boolean): string {
  if (os === "ios") return isPad ? "iPad" : "iPhone";
  if (os === "android") return "Android phone";
  return "Passkey";
}

/** The website's sign-in settings, for adding a passkey where the phone can't (an older Android). */
export const WEB_SECURITY = `${SERVER}/settings?s=security`;

/** What the screen does with a refusal: the server's sentence, and whether
 * it wants the sign-in confirmed first (then it is asked for in place, and
 * the change made again). */
export function problemOf(e: any): { message: string; confirm: boolean } {
  if (e?.reason === "reauth") return { message: "For your safety, confirm it's you first.", confirm: true };
  return { message: e?.message || "Something went wrong. Try again.", confirm: false };
}

/** Why a new password can't be saved yet, as the website says it; null
 * when it can. */
export function passwordProblem(password: string, again: string, min?: number | null): string | null {
  if (min && password.length < min) return `At least ${min} characters.`;
  if (password !== again) return "The two passwords are not the same.";
  return null;
}

/** The authenticator-app link to open, only when it is one (otpauth://):
 * the server's answer is never opened as any other address. */
export function authenticatorLink(uri: string | null | undefined): string | null {
  const u = String(uri || "").trim();
  return /^otpauth:\/\/totp\//i.test(u) ? u : null;
}

/** A sign-in's line: what it is and since when. */
export function sessionLine(r: SessionRow): { title: string; sub: string } {
  const since = new Date(r.started_at);
  const day = Number.isNaN(since.getTime()) ? "" : since.toLocaleDateString();
  return { title: r.label || "PedsHub app", sub: `${r.current ? "This phone · " : ""}${day ? `since ${day}` : ""}`.replace(/ · $/, "") };
}

// Deleting your own account (pedshub-go docs/signin.md, "Deleting your
// account"): asked for here, done seven days later unless the person signs
// in before then and keeps it.

/** What is typed to confirm. */
export const DELETE_WORD = "DELETE";

/** Whether what was typed confirms the deletion. */
export function deleteConfirmed(typed: string): boolean {
  return String(typed || "").trim() === DELETE_WORD;
}

/** Where the day the account will be deleted waits, across signing out, for
 * the sign-in screen to say once. */
export const DELETION_NOTICE = "ph:deletion-due";

/** The day it is due, in this phone's own terms ("Saturday 14 November 2026"
 * as the phone's language writes it). */
export function deletionDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** The sentence the sign-in screen shows after asking for deletion. */
export function deletionNotice(iso: string): string {
  return `Your account will be deleted on ${deletionDate(iso)}. Sign in before then to keep it.`;
}

/** This phone's time zone (an IANA name), so the server's email says the same day. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The answer to a changed password (POST /auth/me/password): pedshub-go
 * signs every other browser and phone out and hands this sign-in a new
 * access token (this one stopped with the others). */
export type PasswordChanged = { status?: string; others_signed_out?: boolean; access_token?: string };

/** What the screen says once the password is saved: that the other
 * devices were signed out when the server says so (an older server does
 * not). */
export function passwordSaved(r: PasswordChanged | undefined): string {
  return r?.others_signed_out ? "Your password is saved. Your other devices were signed out." : "Your password is saved.";
}
