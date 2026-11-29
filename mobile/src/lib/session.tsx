// Who is signed in on this phone (to pedshub.com: lib/server.ts).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { api, configure, currentRefreshToken, serverUrl } from "./api";
import { signOutDevice } from "./push";
import { wipeClips } from "./listen/clips";
import { listenSession } from "./listen/session";
import { clear as clearOutbox, flush } from "./outbox";
import { SERVER } from "./server";
import { load, remove, save } from "./storage";
/** How many changes a forced sign-out could not send (the sign-in screen says so). */
export const DROPPED_AT_SIGN_OUT = "ph:dropped-at-sign-out";

type Tokens = { access: string; refresh: string };

type Session = {
  ready: boolean;
  server: string;
  signedIn: boolean;
  setSignedIn: (tokens: Tokens) => Promise<void>;
  /** Ends this phone's sign-in on the server too, then forgets the tokens. */
  signOut: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

/** Where each session was left on this phone (app/(app)/session/[quizId].tsx). */
async function forgetSittings() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith("ph:play:")));
  } catch { /* nothing kept */ }
}

/** `onSignOut` clears what the server last said, kept on the phone (app/_layout). */
export function SessionProvider({ children, onSignOut }: { children: ReactNode; onSignOut?: () => Promise<void> }) {
  const [ready, setReady] = useState(false);
  const server = SERVER;
  const [signedIn, setSigned] = useState(false);

  // Signing out (or being signed out) leaves nothing of that person's for
  // whoever signs in next: not the tokens — in api.ts too, so a reply still on
  // its way can't save them back — not their changes still waiting to go,
  // not where they were in a session, not their cached pages, not Listen's
  // clips (and an article being read aloud stops).
  //
  // A sign-out the server forced (the sign-in ended) cannot send what is
  // waiting first. How many changes went with it is kept — the number only —
  // for the sign-in screen to say, rather than losing them without a word.
  const forget = useCallback(async (forced = false) => {
    configure(serverUrl(), { access: "", refresh: "" }, () => {}, () => {});
    // Listen stops, and the clips downloaded for it are deleted (A12).
    listenSession.signOut(wipeClips);
    setSigned(false);
    const [, , dropped] = await Promise.all([remove("access"), remove("refresh"), clearOutbox(), forgetSittings()]);
    if (forced && dropped) {
      try { await AsyncStorage.setItem(DROPPED_AT_SIGN_OUT, String(dropped)); } catch { /* nothing to tell then */ }
    }
    await onSignOut?.();
  }, [onSignOut]);

  const keep = useCallback((t: Tokens) => {
    save("access", t.access).catch(() => {});
    if (t.refresh) save("refresh", t.refresh).catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      const [s, access, refresh] = await Promise.all([load("server"), load("access"), load("refresh")]);
      // A phone signed in to another address before the app was fixed to
      // pedshub.com holds that server's tokens, which mean nothing here:
      // they are dropped, once, and the person signs in again.
      if (s && s !== SERVER) {
        await Promise.all([remove("server"), remove("access"), remove("refresh")]);
        configure(SERVER, { access: "", refresh: "" }, keep, () => { forget(true); });
        setSigned(false);
        setReady(true);
        return;
      }
      configure(SERVER, { access: access || "", refresh: refresh || "" }, keep, () => { forget(true); });
      setSigned(!!(access || refresh));
      setReady(true);
    })();
  }, [forget, keep]);

  const setSignedIn = useCallback(async (t: Tokens) => {
    await Promise.all([remove("server"), save("access", t.access), save("refresh", t.refresh)]);
    configure(SERVER, t, keep, () => { forget(true); });
    setSigned(true);
  }, [forget, keep]);

  const signOut = useCallback(async () => {
    // What is waiting goes first, while it still can.
    await flush();
    // This phone comes off the daily practice notification with the sign-in
    // (the server removes the token named; lib/push forgets it here).
    const pushDevice = await signOutDevice();
    try {
      await api.post("/auth/logout", { refresh_token: currentRefreshToken() || undefined, ...(pushDevice ? { push_device: pushDevice } : {}) });
    } catch { /* offline: forget anyway */ }
    await forget();
  }, [forget]);

  const value = useMemo(() => ({ ready, server, signedIn, setSignedIn, signOut }), [ready, server, signedIn, setSignedIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
