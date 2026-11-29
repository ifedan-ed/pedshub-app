// Passkeys in the app (react-native-passkey; a native module, so with a store
// build). The server's WebAuthn options go to the phone's own passkey sheet
// as they are (both sides speak WebAuthn's JSON, base64url); the answer goes
// back to the same /auth/signin/passkey/finish the website uses.
//
// Needs the phone to trust that this app and the relying party belong
// together: on iPhone, app.json's ios.associatedDomains
// ("webcredentials:pedshub.com") and pedshub.com's
// /.well-known/apple-app-site-association; on Android, pedshub.com's
// /.well-known/assetlinks.json naming the app's signing certificate, and the
// server taking the app's origin (SIGNIN_PASSKEY_ANDROID_ORIGINS; pedshub-go
// docs/signin.md). Android's sheet (androidx.credentials, in the 1.1 APK)
// gets the same options; the library adjusts them for it.
import { Passkey } from "react-native-passkey";

export function passkeysSupported(): boolean {
  try { return Passkey.isSupported(); } catch { return false; }
}

/** The phone's passkey sheet for the server's request options; the answer as JSON for the server. */
export async function askPasskey(options: any): Promise<unknown> {
  const request = options?.publicKey ?? options;
  return Passkey.get(request);
}

/** The phone's passkey sheet making a new passkey for the server's creation
 * options (Settings → Sign-in & security); the answer as JSON for the server. */
export async function makePasskey(options: any): Promise<unknown> {
  const request = options?.publicKey ?? options;
  return Passkey.create(request);
}
