// Durations as the analysis screens show them: the time a question took and
// the time a session (or all sessions) took (app/(app)/analysis.tsx,
// app/(app)/session-analysis/[attemptId].tsx).
//
// Both screens had their own copies, and both split before rounding: 59.6
// seconds read "60s" and 119.6 "1m 60s"; 3599 seconds read "60m" (or "0h
// 60m"), and a seven-second exam's total time read "0m" beside "7s" a
// question. Here the value is rounded to the unit shown first and split
// after, and a total under a minute is shown in seconds.

/** Whole seconds as "45s" or "2m 05s" (a question's time). */
export function questionTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

/** A total: "40s" under a minute, "25m" under an hour, then "1h 05m". */
export function totalTime(seconds: number): string {
  if (Math.round(seconds) < 60) return questionTime(seconds);
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}
