// What the app's crash reporter is started with (lib/crash.ts starts it).
// Kept apart from crash.ts, which loads the native SDK, so the tests can
// read exactly what the app asks of the SDK under plain Node.
//
// Reports go to PedsHub's own crash collector, GlitchTip, project
// pedshub-app (mobile/README.md, "Crash reports"), through PedsHub's server:
// the app holds no key of the collector. JavaScript errors go by the SDK's
// tunnel to SERVER/api/v1/errors/app with the X-PedsHub-App header; native
// crashes, which the native SDKs send by themselves and which ignore the
// tunnel, go to the address the placeholder DSN gives them,
// SERVER/api/v1/errors/app/api/0/envelope/. The server (pedshub-go
// internal/crashrelay) checks, counts and rebuilds each report, then
// forwards it with the real DSN. A report carries the app's version and build, the update
// channel, the phone's model and system version, and the error's stack.
// Nothing about the person. JavaScript errors pass through scrubEvent, the
// allow-list the website uses too (src/shared/crash/scrub.ts). Crashes in
// native code are written by the native SDKs and sent on the next start
// without passing through JavaScript, so the options below are what keep
// them clean: no default personal data (no device name, no IP), no
// breadcrumbs, no screenshots or view trees, no session pings and no
// performance traces. The collector scrubs again at ingest.
import type { ReactNativeOptions } from "@sentry/react-native";

import { dropBreadcrumb, scrubEvent } from "@/shared/crash/scrub";

import { SERVER } from "./server";

// The SDK needs a DSN to start and to tell the native SDKs where to send.
// This one has no key and no real project: its key "pedshub_app" is the
// native door's mark (letters and an underscore only, the JavaScript SDK's
// DSN pattern refuses anything else), and its path makes the native SDKs
// post to SERVER/api/v1/errors/app/api/0/envelope/.
export const PLACEHOLDER_DSN = `${SERVER.replace("://", "://pedshub_app@")}/api/v1/errors/app/0`;

// Where JavaScript errors go, and the header the server takes as the app's.
export const TUNNEL = `${SERVER}/api/v1/errors/app`;
export const APP_HEADER = { "X-PedsHub-App": "1" } as const;

/**
 * @param dev a development run (`expo start`): reports are off, so a
 *   developer's mistakes never land among real phones' crashes.
 * @param channel the build's update channel (production on the App Store
 *   build, preview on the Android APK): which line of builds crashed.
 * @param transport the SDK's fetch transport (lib/crash.ts passes
 *   makeFetchTransport). Without it the SDK hands JavaScript errors to the
 *   native SDK, which sends them to the DSN's own address and ignores
 *   `tunnel` and its header; given as a parameter so this file stays free
 *   of the SDK's code for the tests under plain Node.
 */
export function crashOptions(dev: boolean, channel: string | null, transport?: ReactNativeOptions["transport"]): ReactNativeOptions {
  return {
    dsn: PLACEHOLDER_DSN,
    tunnel: TUNNEL,
    transport,
    transportOptions: { headers: { ...APP_HEADER } },
    enabled: !dev,
    environment: channel ?? "no-channel",
    sendDefaultPii: false,
    sampleRate: 1,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: dropBreadcrumb,
    maxBreadcrumbs: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // A failed request's URL, headers and body are a person's data.
    enableCaptureFailedRequests: false,
    enableAutoSessionTracking: false,
    enableAutoPerformanceTracing: false,
    tracesSampleRate: 0,
    // Crashes in native code (Objective-C, Swift, Java, Kotlin, C) too.
    enableNative: true,
    enableNativeCrashHandling: true,
  };
}
