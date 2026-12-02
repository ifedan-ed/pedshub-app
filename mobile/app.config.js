// app.json holds the app's whole config; this file adds the one value that
// cannot live in the repository: Android's google-services.json (Firebase
// project danitex-apps), which gives the phone its FCM token for the daily
// practice reminder (src/lib/push.ts).
//
// It comes from the EAS file variable GOOGLE_SERVICES_JSON (environments
// production, preview, development; on this server the same file is
// the build server's copy of google-services.json). That file holds PedsHub's
// Android app only, cut from the Firebase project's file for all the apps
// (the build server's copy of the Firebase project's file): the fingerprint counts its
// contents, so adding another app to Firebase must not change PedsHub's
// runtime (it did on 2026-11-24, before the cut). EAS hands a build the path of
// its copy in that variable. One explicit setting: an Android build on EAS
// without it stops here, rather than building an app that can never get a
// token. Elsewhere (iOS builds, the web build, tests) it is simply not used:
// googleServicesFile is read for Android only.
//
// The fingerprint (the runtime over-the-air updates are matched on) counts
// the file's contents, not its path (@expo/fingerprint hashes a
// googleServicesFile "contents only"), so a check on this server matches an
// EAS build as long as GOOGLE_SERVICES_JSON names the same file here:
// scripts/safe-update.mjs requires it for Android, and `eas build -p
// android` started from this server needs it too (EAS compares the
// runtime it computes with the one computed here and stops on a mismatch).
//
// Over-the-air updates come from PedsHub's own API (pedshub-go's
// internal/appupdates, since 2026-12-01; the owner: "Please move all app
// processes off expo"), signed with PedsHub's key: the app refuses an update
// whose signature does not check against certs/certificate.pem (RELEASING.md,
// "Over-the-air updates"). EXPO_UPDATES_LINE=1 gives back the config the
// builds before were made with (Expo's server, app.json's updates, no
// certificate), and with it their fingerprint: only for publishing to those
// builds through `eas update` (scripts/safe-update.mjs) until they are
// replaced. Never set for a build.
// The store version of the last builds that ask Expo (1.3.0, App Store build
// 11 and Google Play's): every build from 1.3.1 on asks PedsHub.
const EXPO_LINE_VERSION = "1.3.0";
const OWN_UPDATES = {
  url: "https://pedshub.com/api/v1/app-updates/manifest",
  codeSigningCertificate: "./certs/certificate.pem",
  codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" },
};

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON;
  if (process.env.EAS_BUILD_PLATFORM === "android" && !file) {
    throw new Error("GOOGLE_SERVICES_JSON is not set: add the EAS file variable (google-services.json) for this build's environment.");
  }
  const withFile = file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
  // The old builds' config whole: Expo's server and their store version (the
  // version counts in the fingerprint), so their runtime is what they run.
  return process.env.EXPO_UPDATES_LINE === "1" ? { ...withFile, version: EXPO_LINE_VERSION } : { ...withFile, updates: OWN_UPDATES };
};
