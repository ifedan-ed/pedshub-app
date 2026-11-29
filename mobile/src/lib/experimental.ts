// Experimental questions: new questions still being reviewed. The learner
// chooses whether new sessions may include them, a setting kept with their
// others (GET/PUT /auth/me/settings, as the website's builder keeps it). On
// by default: a server that doesn't send the key means on. Turned off, the
// server leaves them out of every new session and of the builder's count
// (GET /questions/builder/count), so the count is asked for again after a
// change. An older server refuses the key (422 "Unknown setting"): the switch
// then goes back to what it was.
import { ApiError, api } from "./api";

export const SETTINGS_PATH = "/auth/me/settings";

export type Settings = { include_experimental?: boolean | null };

/** Whether new sessions may include experimental questions: true unless the learner turned it off. */
export function includesExperimental(settings?: Settings | null): boolean {
  return settings?.include_experimental !== false;
}

/** The learner's settings, as the server keeps them. */
export function loadSettings(): Promise<Settings> {
  return api.get<Settings>(SETTINGS_PATH);
}

/**
 * Shows the new choice at once, saves it (only this key: the server merges),
 * and on a refusal shows the old choice again and throws what to tell the learner.
 */
export async function saveIncludeExperimental(on: boolean, show: (on: boolean) => void): Promise<void> {
  show(on);
  try {
    await api.put(SETTINGS_PATH, { include_experimental: on });
  } catch (e) {
    show(!on);
    throw new Error(saveFailure(e));
  }
}

/** What to say when the choice wasn't saved. */
export function saveFailure(e: unknown): string {
  // An older server that doesn't know the setting yet.
  if (e instanceof ApiError && e.status === 422) return "Couldn't save this setting yet. Try again later.";
  return e instanceof Error && e.message ? e.message : "Couldn't save this setting. Try again.";
}
