// Something that runs only while the app is in front: started now if it is,
// stopped when the app goes behind (the phone locked, another app), started
// again on its return. For the article screen's following check (A8), which
// has nothing to do in the background and on iPhone would otherwise keep
// running there (JavaScript's timers run on while Listen plays).
type AppStateLike = {
  currentState: string;
  addEventListener(type: "change", listener: (state: string) => void): { remove(): void };
};

/** Runs `begin` while `appState` is "active"; `begin` returns its own stop. Returns the stop of it all. */
export function whileActive(appState: AppStateLike, begin: () => () => void): () => void {
  let end: (() => void) | null = null;
  const sync = (state: string) => {
    if (state === "active" && !end) end = begin();
    else if (state !== "active" && end) { end(); end = null; }
  };
  sync(appState.currentState);
  const sub = appState.addEventListener("change", sync);
  return () => {
    sub.remove();
    if (end) { end(); end = null; }
  };
}
