import { useEffect, useRef, useState } from "react";
import { Appearance, AppState, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { DarkTheme, DefaultTheme, router, SplashScreen, Stack, ThemeProvider, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SyncBar } from "@/components/SyncBar";
import { ToastHost } from "@/components/ui";
import { initCrashReports, wrapRoot } from "@/lib/crash";
import { listenSession } from "@/lib/listen/session";
import { isOnline, onOnlineChange } from "@/lib/net";
import { flush, onSynced } from "@/lib/outbox";
import { followTaps, followTokenChanges, keepRegistered } from "@/lib/push";
import { SessionProvider, useSession } from "@/lib/session";
import { storeDemoActive } from "@/lib/storeDemo";
import { palettes, useColors, useScheme, type Scheme } from "@/lib/theme";
import { createSplitPersister } from "@/lib/cachePersister";
import { cacheShelf } from "@/lib/cacheShelf";
import { checkInBackground, updateOnReturn } from "@/lib/updates";

// Crash reports start first, so an error while the app starts is caught
// too (lib/crash.ts; off in development).
initCrashReports();

const WEEK = 7 * 24 * 3600_000;

// What the server said last time stays on the phone (a week), so the app
// opens at once and works without a connection; whenever there is one, the
// screen is refreshed from the server. Offline, requests wait instead of failing.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, gcTime: WEEK, retry: 1, networkMode: "offlineFirst", refetchOnReconnect: false, refetchOnWindowFocus: false },
    mutations: { networkMode: "offlineFirst" },
  },
});

// One encrypted file per query (lib/cachePersister, lib/cacheShelf). The
// cache kept before 2026-11-29 as one AsyncStorage value ("ph:cache") is read
// once, if it still can be, and deleted.
const LEGACY_KEY = "ph:cache";
const persister = createSplitPersister({
  shelf: cacheShelf,
  legacy: {
    read: async () => {
      const text = await AsyncStorage.getItem(LEGACY_KEY);
      return text ? JSON.parse(text) : undefined;
    },
    remove: () => AsyncStorage.removeItem(LEGACY_KEY),
  },
});
// Signing out takes it off the phone too: the next account opened on the last
// one's name, stats and lists until each screen was read again.
const forgetCache = async () => {
  queryClient.clear();
  await persister.removeClient();
};

// Staying in step with the server: send what's waiting on the phone first,
// then refresh what's on screen — when the app comes to the front, when the
// connection comes back, and every minute while it's open (so work done on
// the web shows up here too). Not a sitting in progress (a deck being studied,
// a session being sat, marked `meta.sitting`): reloading one mid-way started
// it again, losing the cards done, Undo and the clocks. Nor an article being
// read (`meta.reading`) once the server has sent it: its text doesn't change
// under the reader, and each refresh fetched the whole article again (telling
// the server it was opened again) to draw the same words. One it couldn't send
// (on "Try again"), or whose fresh copy on opening it couldn't, is tried again
// here like any other screen. Both are read afresh when next opened.
const refresh = () => queryClient.invalidateQueries({ refetchType: "active", predicate: (q) => !q.meta?.sitting && !(q.meta?.reading && q.state.status === "success") });
function resync() {
  // Not while App Store sample data is on screen (test builds only).
  if (!isOnline() || storeDemoActive()) return;
  flush().then(refresh);
}
AppState.addEventListener("change", (s) => { if (s === "active") resync(); });
// Whatever sent the last waiting change (a retry, a reconnect), refresh after.
onSynced(() => { if (!storeDemoActive()) refresh(); });
onOnlineChange(resync);
// Every 60 s (60_000 ms) while the app is in front. docs/limits.md (the app).
setInterval(() => { if (AppState.currentState === "active") resync(); }, 60_000);

// The navigators' own theme (headers, tab bar, a screen's ground) in each
// scheme, from react-navigation's light or dark one with PedsHub's colours.
const NAV_THEMES = Object.fromEntries((["light", "dark"] as const).map((scheme) => {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const c = palettes[scheme];
  return [scheme, { ...base, colors: { ...base.colors, background: c.bg, card: c.card, text: c.text, border: c.border, primary: c.primary } }];
})) as Record<Scheme, typeof DefaultTheme>;

// The splash stays up until the first screen is drawn with what the phone
// has: the stored sign-in read (so no screen asks the server anything before
// it has this phone's token) and the saved cache restored (so Home opens on
// the last numbers, not on empty boxes that fill a moment later). Then it
// goes on the first frame of a screen in the app's own colours, so there is
// never a white or black frame between the splash and the app. Nothing on
// the network is waited for: an update is looked for behind the screen
// (lib/updates), and screens refresh themselves once they are up.
SplashScreen.preventAutoHideAsync().catch(() => {});

// How long the splash waits for the saved cache (2.5 s). Restoring takes a
// few hundred milliseconds even with a full cache (MAX_TOTAL_CHARS); past
// this the screens are drawn anyway, with their placeholders, and fill in
// when it is done. docs/limits.md (the app).
const RESTORE_WAIT_MS = 2500;
let restoredOnce = false;
const restoredListeners = new Set<() => void>();
function markRestored() {
  restoredOnce = true;
  restoredListeners.forEach((l) => l());
}

/** True once the saved cache has been restored (or failed, or took too long). */
function useCacheRestored(): boolean {
  const [done, setDone] = useState(restoredOnce);
  useEffect(() => {
    if (done) return;
    const finish = () => setDone(true);
    restoredListeners.add(finish);
    const t = setTimeout(finish, RESTORE_WAIT_MS);
    return () => { restoredListeners.delete(finish); clearTimeout(t); };
  }, [done]);
  return done;
}

const TAB_PAGES = new Set(["/", "/study", "/plans", "/cards", "/library", "/more"]);

function RootNavigator() {
  const { ready: sessionRead, signedIn } = useSession();
  const restored = useCacheRestored();
  const ready = sessionRead && restored;
  const colors = useColors();
  // A waiting update goes in on the way back to the app, from a tab's own
  // page only, and never while Listen is open (A19): an article is never a
  // tab's page, so this is a second guard, not the only one.
  const pathname = usePathname();
  const here = useRef(pathname);
  useEffect(() => { here.current = pathname; }, [pathname]);
  useEffect(() => updateOnReturn(
    () => TAB_PAGES.has(here.current) && !listenSession.isActive(),
    // The scheme at the moment of the restart, read then (not when this was set up).
    () => {
      const c = palettes[Appearance.getColorScheme() === "dark" ? "dark" : "light"];
      return { background: c.bg, spinner: c.primary };
    },
  ), []);
  // The first frame is up: the splash goes (on the next frame, once it has
  // been painted), and only then is an update looked for.
  const shown = useRef(false);
  const firstFrame = () => {
    if (shown.current) return;
    shown.current = true;
    requestAnimationFrame(() => SplashScreen.hide());
    checkInBackground();
  };
  // The daily practice reminder (lib/push): a tap opens today's session (or
  // the cards), and the update notification's opens the App Store, once
  // signed in and the screens are up. A phone that was asked and allowed
  // registers again (never a prompt here: permission is asked only after
  // the first finished session), and again whenever the system hands it a
  // new token. Nothing on a build without expo-notifications.
  useEffect(() => {
    if (!ready || !signedIn) return;
    keepRegistered().catch(() => {});
    const stopTokens = followTokenChanges();
    const stopTaps = followTaps((screen) => router.push(screen as any));
    return () => { stopTokens(); stopTaps(); };
  }, [ready, signedIn]);
  if (!ready) return null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }} onLayout={firstFrame}>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="signin" options={{ animation: "fade" }} />
        <Stack.Screen name="join" />
      </Stack.Protected>
    </Stack>
    </View>
  );
}

function RootLayout() {
  const scheme = useScheme();
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient}
        onSuccess={markRestored} onError={markRestored}
        persistOptions={{ persister, maxAge: WEEK, buster: "1", dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === "success" && !q.meta?.noPersist } }}>
        <SessionProvider onSignOut={forgetCache}>
          <ThemeProvider value={NAV_THEMES[scheme]}>
            <ToastHost>
              {/* Dark words on the light theme, light ones on the dark. */}
              <StatusBar style={scheme === "dark" ? "light" : "dark"} />
              <RootNavigator />
              <SyncBar />
            </ToastHost>
          </ThemeProvider>
        </SessionProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

// Wrapped so an error that escapes every screen is reported before the app
// closes (lib/crash.ts).
export default wrapRoot(RootLayout);
