// Starts the app's crash reports (what they carry: lib/crashOptions.ts).
//
// The SDK is native (@sentry/react-native and its Expo config plugin in
// app.json), so it reaches a phone only with a new store build; an
// over-the-air update to an older build cannot carry it (mobile/README.md,
// "Crash reports").
import * as Sentry from "@sentry/react-native";
// The browser SDK's fetch transport, from the same package and version
// @sentry/react-native takes it from itself (its sdk.js): the one transport
// that honours `tunnel` (crashOptions.ts).
import { makeFetchTransport } from "@sentry/react";
import * as Updates from "expo-updates";

import { crashOptions } from "./crashOptions";

let started = false;

/** Start crash reports once, before the first screen renders. */
export function initCrashReports(): void {
  if (started) return;
  started = true;
  Sentry.init(crashOptions(__DEV__, Updates.channel, makeFetchTransport));
}

/** The root component, wrapped so a render error is reported. */
export const wrapRoot = Sentry.wrap;
