// This phone's part in the daily practice reminder (pedshub-go
// docs/daily-practice.md) and the app update notification (pedshub-go
// docs/update-notify.md: "PedsHub 1.3.0 is available", once per version,
// which opens the App Store).
//
// There are no settings (the owner, 2026-11-13): the phone is asked once, with
// the system's own prompt, right after the person's first finished practice
// session on it (the website asks at the same moment, inside the Finish
// click). Never at start, never again after an answer, allowed or refused,
// and never in the way of the finish: the session screen does not wait for
// it. If allowed, this phone's native push token is registered with the
// account, and the server sends one notification a day at the person's
// usual practice time (the average of their last week's session starts).
// The phone's Settings is the only off switch, and the only way back on: a
// phone allowed there later registers on its next start.
//
// The token is the native one (getDevicePushTokenAsync): the APNs device
// token on iOS, the FCM registration token on Android. The server sends to
// Apple and Google directly; there is no Expo push token and no Expo push
// service anywhere in this path. Each registration also carries this
// build's native version, so the server can tell a phone behind the App
// Store once that a new one is out.
//
// expo-notifications is native code that only builds from 1.3.0 on have.
// The JavaScript here also runs, over the air, on 1.2.0, where importing
// expo-notifications would throw at once (its modules are required natively
// at import). So it is never imported at the top: `notifications()` first
// asks Expo whether the native module is in this build
// (requireOptionalNativeModule, which answers null rather than throwing) and
// only then requires the package. On a build without it every function here
// does nothing, and the phone is not marked asked (1.3.0 asks on its first
// finish).
import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";

import { api } from "./api";
import { load, remove, save } from "./storage";

type Notifications = typeof import("expo-notifications");

/** The Android channel the server sends to (notify.Notification.Topic). */
export const CHANNEL = "daily-practice";
// This phone's registered device, as {kind, token}: what signing out names,
// and what a new token replaces (kept in the keychain, with the sign-in).
const TOKEN_KEY = "push-device";
// Set once this phone has been asked (whatever the answer): never again.
// In AsyncStorage, not the keychain: iOS keeps the keychain through a
// reinstall but forgets the permission, so a reinstalled app asks again.
const ASKED_KEY = "push-asked";
// How long the system may take to hand over a token. A phone without push
// services (an Android phone with no Google Play services; a simulator)
// can leave the request unanswered for good: past this, nothing is
// registered and a line is logged.
export const TOKEN_WAIT_MS = 15_000;

let cached: Notifications | null | undefined;

/** expo-notifications, when this build has it; null on a build without it,
 * and on the web build (the website has its own desktop notifications). */
export function notifications(): Notifications | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === "web") return cached;
  // The token manager is the module the device token needs; a build has all
  // of expo-notifications' modules or none.
  if (!requireOptionalNativeModule("ExpoPushTokenManager")) return cached;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cached = require("expo-notifications") as Notifications;
  return cached;
}

/** For tests: forget what was found. */
export function resetForTests(module?: Notifications | null) { cached = module; }

/** This build's native version (expo-application's nativeApplicationVersion:
 * CFBundleShortVersionString on iOS, versionName on Android), the version
 * the App Store's is compared with. Native code too, so asked for the same
 * way as expo-notifications: null on a build without it (and never loaded
 * there). Not app.json's version from expo-constants: that is the running
 * JavaScript's, which says nothing certain about the installed binary. */
export function nativeVersion(): string | null {
  if (Platform.OS === "web" || !requireOptionalNativeModule("ExpoApplication")) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const app = require("expo-application") as typeof import("expo-application");
  return app.nativeApplicationVersion ?? null;
}

type Device = { kind: "apns" | "fcm"; token: string };

// This phone's zone: the person's day and usual time are on the clock of
// their newest device.
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function channel(n: Notifications) {
  // Android 13 and later: the channel must exist before permission is asked
  // for, or the prompt never appears. Its name is what Android's own
  // notification settings list for PedsHub.
  if (Platform.OS !== "android") return;
  await n.setNotificationChannelAsync(CHANNEL, {
    name: "Daily practice", importance: n.AndroidImportance.DEFAULT,
  });
}

async function stored(): Promise<Device | null> {
  const raw = await load(TOKEN_KEY).catch(() => null);
  try {
    const d = raw ? (JSON.parse(raw) as Device) : null;
    return d && d.token && (d.kind === "apns" || d.kind === "fcm") ? d : null;
  } catch {
    return null;
  }
}

// The server's route for taking one phone's token off, by the token itself
// (FCM tokens hold ':', so it is encoded): a token this phone replaced, or
// one whose permission was taken away in Settings.
const devicePath = (d: Device) => `/me/push-devices/${d.kind}/${encodeURIComponent(d.token)}`;

/** The system's token for this phone, or null when it gives none within
 * `ms` (or refuses): logged, never thrown, so nothing waits on it. */
async function tokenWithin(n: Notifications, ms: number): Promise<{ type: string; data: unknown } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), ms); });
  try {
    const got = await Promise.race([n.getDevicePushTokenAsync(), late]);
    if (got === "late") {
      console.warn(`push: no notification token from the system within ${ms / 1000} s; not registered`);
      return null;
    }
    return got;
  } catch (e) {
    console.warn("push: the system gave no notification token:", e instanceof Error ? e.message : String(e));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Registers this phone with the account (permission already given): the
 * token handed in (a token change), or the one the system gives now. A token
 * different from the one registered before replaces it: the old one is taken
 * off, so the server does not keep sending to a token this phone dropped
 * until Apple or Google call it gone. */
async function register(n: Notifications, fresh?: { type: string; data: unknown }): Promise<boolean> {
  // The server requires a phone's version. Every build with
  // expo-notifications has expo-application (a dependency of both the app
  // and expo-notifications), so a missing one is a broken build: nothing is
  // registered rather than a made-up version sent.
  const version = nativeVersion();
  if (!version) return false;
  const got = fresh ?? (await tokenWithin(n, TOKEN_WAIT_MS));
  if (!got) return false;
  const { type, data } = got;
  if (typeof data !== "string" || !data || (type !== "ios" && type !== "android")) return false;
  const device: Device = { kind: type === "ios" ? "apns" : "fcm", token: data };
  await api.post("/me/push-devices", { kind: device.kind, token: device.token, time_zone: zone(), app_version: version });
  const before = await stored();
  await save(TOKEN_KEY, JSON.stringify(device));
  if (before && (before.token !== device.token || before.kind !== device.kind)) {
    await api.del(devicePath(before)).catch(() => {});
  }
  return true;
}

// One ask at a time: a second finish while the prompt is up waits on the
// first rather than asking again.
let asking: Promise<void> | null = null;

/**
 * After a practice session is finished on this phone (a study session's
 * last answer, an exam handed in): the first time, asks the system for
 * permission (its own prompt, nothing of ours) and, if allowed, registers
 * the phone. Never asks again, whatever the answer. Never throws: the
 * session screen starts it and moves on, and a failure is only logged.
 */
export function askOnceAfterFinish(): Promise<void> {
  asking ??= ask().catch((e) => {
    console.warn("push: asking after the finish failed:", e instanceof Error ? e.message : String(e));
  }).finally(() => { asking = null; });
  return asking;
}

async function ask(): Promise<void> {
  const n = notifications();
  // A build without the module is not marked asked: the next build asks.
  if (!n || (await AsyncStorage.getItem(ASKED_KEY))) return;
  // A hand-in sent later by the outbox can finish with the app in the
  // background, where the prompt cannot show: the next finish asks.
  if (AppState.currentState !== "active") return;
  // Marked first: a prompt left unanswered (the app closed on it) still
  // counts as asked.
  await AsyncStorage.setItem(ASKED_KEY, new Date().toISOString());
  await channel(n);
  let perm = await n.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) {
    perm = await n.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  }
  if (perm.granted) await register(n);
}

/** On opening the app signed in, once this phone has been asked: with
 * permission given, registers again with no prompt (a new zone after
 * travel, a new token after a restore, a new version after an update from
 * the App Store, another account signed in). With permission taken away in
 * the phone's Settings, the token registered before is taken off the
 * server, and nothing more: no prompt, no message. Before the first finish
 * nothing happens, even where the phone allows notifications without asking
 * (Android 12 and older). */
export async function keepRegistered(): Promise<void> {
  const n = notifications();
  if (!n || !(await AsyncStorage.getItem(ASKED_KEY))) return;
  const perm = await n.getPermissionsAsync();
  if (!perm.granted) {
    const before = await stored();
    if (!before) return;
    await api.del(devicePath(before));
    await remove(TOKEN_KEY).catch(() => {});
    return;
  }
  await channel(n);
  await register(n);
}

/** Follows the system handing this phone a new token while the app runs
 * (iOS after a restore, Android after FCM rotates it): registered at once
 * when this phone registered one before. Returns the cleanup. */
export function followTokenChanges(): () => void {
  const n = notifications();
  if (!n) return () => {};
  const sub = n.addPushTokenListener((token) => {
    stored().then((before) => (before ? register(n, token) : false)).catch((e) => {
      console.warn("push: registering the new token failed:", e instanceof Error ? e.message : String(e));
    });
  });
  return () => sub.remove();
}

/** This phone as signing out names it, so the server takes it off; the
 * token kept here goes either way. Being asked stays: the phone was asked,
 * and the next person to sign in on it is registered if it allows
 * notifications. */
export async function signOutDevice(): Promise<{ kind: Device["kind"]; address: string } | null> {
  const d = await stored();
  await remove(TOKEN_KEY).catch(() => {});
  return d ? { kind: d.kind, address: d.token } : null;
}

/** Where a tap goes: the server's `open` (notify.Notification.Open). */
export function screenFor(data: unknown): "/daily-practice" | "/review" | null {
  const open = (data as { open?: unknown } | null)?.open;
  if (open === "daily-practice") return "/daily-practice";
  if (open === "cards") return "/review";
  return null;
}

/** The App Store page a tap on the update notification opens (the server's
 * `url` with `open` "app-store": Apple's trackViewUrl), or null. Only an App
 * Store address is opened, so a payload can never send the phone elsewhere. */
export function storeFor(data: unknown): string | null {
  const d = data as { open?: unknown; url?: unknown } | null;
  if (d?.open !== "app-store" || typeof d.url !== "string") return null;
  return d.url.startsWith("https://apps.apple.com/") || d.url.startsWith("itms-apps://") ? d.url : null;
}

/** Shows a notification that arrives while the app is open, and follows a
 * tap: the one that opened the app, and any later one. The daily practice's
 * opens a screen (go); the update notification's opens the App Store.
 * Returns the cleanup. */
export function followTaps(go: (screen: string) => void): () => void {
  const n = notifications();
  if (!n) return () => {};
  n.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  const follow = (response: { notification: { request: { content: { data?: unknown } } } } | null) => {
    const data = response?.notification.request.content.data;
    const store = storeFor(data);
    if (store) {
      // Leaves the app for the App Store; nothing to do if it cannot.
      Linking.openURL(store).catch(() => {});
      return;
    }
    const screen = screenFor(data);
    if (screen) go(screen);
  };
  n.getLastNotificationResponseAsync().then((r) => {
    if (!r) return;
    follow(r);
    // Followed once: a later start of the app does not open it again.
    n.clearLastNotificationResponseAsync().catch(() => {});
  }).catch(() => {});
  const sub = n.addNotificationResponseReceivedListener(follow);
  return () => sub.remove();
}
