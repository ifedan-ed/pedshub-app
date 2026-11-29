// A count with its noun agreeing: "1 question", "12 questions". The session
// list said "1 questions" under every one-question session (2026-11-28
// walkthrough); a plan of one question would have said the same.

/** `n` and the noun, singular for exactly one (nouns that add an "s"). */
export function countOf(n: number, noun: string): string {
  return `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`;
}
