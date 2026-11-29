// The learner's exam date, as the website says it (frontend/src/utils/examDate.js):
// "Exam on 12 March · 47 days". The date is a calendar day (YYYY-MM-DD), read
// as the learner's own local day.

/** A YYYY-MM-DD string as a local-midnight Date, or null. */
export function parseDay(iso?: string | null): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Today (or `now`) as YYYY-MM-DD in local time. */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whole days from today to the exam: 0 on the day, negative once it has passed. */
export function daysUntil(iso?: string | null, now = new Date()): number | null {
  const day = parseDay(iso);
  if (!day) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((day.getTime() - today.getTime()) / 86400000);
}

/** "12 March", with the year when it is not this year's. */
export function dayName(iso?: string | null, now = new Date()): string {
  const day = parseDay(iso);
  if (!day) return "";
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" };
  if (day.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return day.toLocaleDateString("en-GB", options);
}

/** "47 days", "tomorrow", "today", "passed". */
export function daysText(left: number | null | undefined): string {
  if (left === null || left === undefined) return "";
  if (left < 0) return "passed";
  if (left === 0) return "today";
  if (left === 1) return "tomorrow";
  return `${left} days`;
}

/** "Exam on 12 March · 47 days", or "" with no date. */
export function examLabel(iso?: string | null, now = new Date()): string {
  if (!parseDay(iso)) return "";
  return `Exam on ${dayName(iso, now)} · ${daysText(daysUntil(iso, now))}`;
}
