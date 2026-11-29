// Whether Listen is on, its default speed, the speeds offered, and the
// player's wording, all of it the admin's (Settings → Listen), from
// GET /listen/config. The website keeps it in localStorage and refreshes it
// quietly behind (useListenConfig.js); here it is a React Query like any
// other screen's data, kept on the phone with the rest for a week
// (app/_layout.tsx), so the Listen button is drawn with the article, and
// refreshed by the app's one-minute resync while an article is open. On the
// first open on a phone nothing is shown until the answer comes, which is
// better than a button that pops in labelled wrongly.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";

import { api } from "../api";
import { SPEED_KEY } from "./plan";

export type ListenCopy = Record<string, string>;
export type ListenConfig = { enabled: boolean; speed: number; speeds: number[]; copy: ListenCopy };

export const LISTEN_CONFIG_KEY = ["listen-config"] as const;

export function useListenConfig(): ListenConfig | null {
  const q = useQuery({
    queryKey: LISTEN_CONFIG_KEY,
    queryFn: () => api.get<ListenConfig>("/listen/config"),
    staleTime: 60_000,
  });
  const data = q.data;
  return data && typeof data === "object" && data.copy ? data : null;
}

// The speed chosen last time (W26), read once per app start: the player
// starts at it, and an invalid one falls back to Settings → Listen's.
let savedSpeed: number | null | undefined;
let reading: Promise<number | null> | null = null;

export function readSavedSpeed(): Promise<number | null> {
  if (savedSpeed !== undefined) return Promise.resolve(savedSpeed);
  if (!reading) {
    reading = AsyncStorage.getItem(SPEED_KEY)
      .then((raw) => { savedSpeed = raw == null ? null : Number(raw); return savedSpeed; })
      .catch(() => { savedSpeed = null; return null; });
  }
  return reading;
}

/** The saved speed if it has been read, else undefined. */
export const savedSpeedNow = () => savedSpeed;

export function rememberSpeed(speed: number) {
  savedSpeed = speed;
  AsyncStorage.setItem(SPEED_KEY, String(speed)).catch(() => { /* kept for this run only */ });
}

/** The speed the player starts at: the one saved, when it is on offer. */
export function startSpeed(config: ListenConfig): number {
  const saved = savedSpeed;
  return saved != null && config.speeds.includes(saved) ? saved : config.speed;
}

/** Reads the saved speed while an article is open, so it is there by the time Listen is pressed. */
export function useSavedSpeed() {
  const [, setRead] = useState(savedSpeed !== undefined);
  useEffect(() => { readSavedSpeed().then(() => setRead(true)); }, []);
}
