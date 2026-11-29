// The one Listen app-wide. Listen on another article stops the first (A14),
// and signing out stops it (lib/session.tsx). Leaving the article that owns
// it stops it too, but that is the article screen's own doing (its unmount);
// another screen opened over the article only pauses it.
import type { Engine } from "./engine";

type Active = { owner: string; engine: Engine };

let active: Active | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => { try { fn(); } catch { /* the listener's own */ } });

export const listenSession = {
  /** `engine` is now the one playing, for the screen `owner`; any other stops. */
  claim(owner: string, engine: Engine) {
    if (active && active.engine !== engine) active.engine.destroy();
    active = { owner, engine };
    notify();
  },
  /** The screen let go of its engine (closed, or left). */
  release(engine: Engine) {
    if (active?.engine !== engine) return;
    active = null;
    notify();
  },
  /** Stops whatever is playing. */
  stop() {
    const was = active;
    active = null;
    was?.engine.destroy();
    notify();
  },
  /** Signing out (lib/session.tsx `forget`): the article being read aloud
   * stops, and every clip downloaded for it is deleted (`wipe`, A12), so
   * nothing of this person's is left for whoever signs in next. */
  signOut(wipe: () => void) {
    listenSession.stop();
    wipe();
  },
  /** Whether a Listen is open anywhere: a waiting over-the-air update is
   * then not put in on the way back to the app (lib/updates, A19). */
  isActive: () => active != null,
  owner: () => active?.owner ?? null,
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};
