// This phone's known-device token (pedshub-go internal/signin/knowndevice.go,
// "smart lockout"): the server hands it over in every finished sign-in's
// answer ("known_device") and the app sends it back with its next
// /auth/signin/start (and /auth/signin/reset, the other route that takes it).
// With it, wrong tries made on this phone count in a bucket of this phone's
// own, with gentler numbers, so a stranger guessing the owner's password
// anywhere else can never lock the owner out of their own phone. The website
// gets the same through an HttpOnly cookie; a phone's fetch has no cookie jar
// the app can rely on, so the app keeps it itself.
//
// Kept in the secure store beside the tokens (lib/storage), under a key of
// its own, and deliberately NOT forgotten at sign-out: it signs nobody in
// (the server signs it and reads only HMAC tags of the accounts that signed
// in here, no address or name), and forgetting it would make the owner's
// next sign-in count as a stranger's again. One key is enough: the app talks
// only to pedshub.com (lib/server).
//
// The store is passed in, not imported, so these rules run under node's test
// runner without the native secure store (tests/known-device.test.cjs); the
// screens pass lib/storage.

/** The secure-store key the token is kept under. */
export const KNOWN_DEVICE_KEY = "known_device";

/** The two calls of lib/storage this needs. */
export type TokenStore = {
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
};

// The server's routes refuse a known_device longer than 400 characters
// (maxLength:"400" in internal/server/signin.go), and a refusal would stop
// the sign-in itself. So only something shaped like the server's own token,
// "kd1.<base64url>.<base64url>", within that length, is ever sent or kept;
// anything else (a damaged store, a future format) is dropped and the phone
// simply counts as a new device, which is what the server does with a token
// it cannot verify anyway.
const TOKEN = /^kd1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_LENGTH = 400;

/** Whether `v` looks like a known-device token the server would accept. */
export function isKnownDeviceToken(v: unknown): v is string {
  return typeof v === "string" && v.length <= MAX_LENGTH && TOKEN.test(v);
}

/** `body` with this phone's token added as known_device, when one is kept.
 * A secure store that cannot be read (locked keychain, first unlock not yet
 * made) must never stop a sign-in: the start goes without the token and is
 * counted as from a new device, the server's strict but safe default. */
export async function withKnownDevice<B extends object>(store: TokenStore, body: B): Promise<B & { known_device?: string }> {
  let kept: string | null = null;
  try {
    kept = await store.load(KNOWN_DEVICE_KEY);
  } catch {
    kept = null;
  }
  return isKnownDeviceToken(kept) ? { ...body, known_device: kept } : body;
}

/** Keeps the token a finished sign-in's answer carries. Every "signed_in"
 * answer has a fresh one (the server adds this account to the token the
 * start sent, or makes a new one), so the newest always replaces the last.
 * A failed save is not the sign-in's failure either: the person is signed
 * in, and only their next sign-in counts as from a new device. */
export async function keepKnownDevice(store: TokenStore, answer: { status?: string; known_device?: unknown }): Promise<void> {
  if (answer.status !== "signed_in" || !isKnownDeviceToken(answer.known_device)) return;
  try {
    await store.save(KNOWN_DEVICE_KEY, answer.known_device);
  } catch {
    // Not kept: see above.
  }
}
