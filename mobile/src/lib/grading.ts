// Checking the cards that can be checked, on the phone, exactly as the
// website does (frontend/src/utils/cardGrading.js). Ordering, matching and
// list recall are compared with the answer and the result is shown as
// information; nothing here picks a rating.

/** An ordering, scored by the share of pairs in the right relative order. */
export function orderingScore(arranged: number[]): number {
  const n = arranged.length;
  if (n < 2) return 1;
  let right = 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      total += 1;
      if (arranged[i] < arranged[j]) right += 1;
    }
  }
  return right / total;
}

/** Which positions hold the right item. */
export function orderingMarks(arranged: number[]): boolean[] {
  return arranged.map((item, position) => item === position);
}

/** Matching: `chosen[i]` is the right-hand index picked for left item i. */
export function matchingScore(pairs: unknown[], chosen: Record<number, number | null>): number {
  if (!pairs.length) return 1;
  return pairs.reduce<number>((sum, _p, i) => sum + (chosen[i] === i ? 1 : 0), 0) / pairs.length;
}

/** List recall: the share of items marked as got. */
export function listScore(marks: boolean[]): number {
  if (!marks.length) return 1;
  return marks.filter(Boolean).length / marks.length;
}

export type Answer = { arrangement: number[]; chosen: Record<number, number | null>; typed: string; marks: boolean[] };

/** The comparison in words, for the reveal. */
export function resultLine(cardType: string, card: { matching?: { pairs: unknown[] } } | null, answer: Answer): string {
  if (cardType === "ordering") {
    const arranged = answer.arrangement || [];
    const inPlace = orderingMarks(arranged).filter(Boolean).length;
    return `${inPlace} of ${arranged.length} in place · ${Math.round(orderingScore(arranged) * 100)}% of pairs in order`;
  }
  if (cardType === "matching") {
    const pairs = card?.matching?.pairs || [];
    const right = pairs.filter((_p, i) => answer.chosen?.[i] === i).length;
    return `${right} of ${pairs.length} matched`;
  }
  if (cardType === "list_recall") {
    const marks = answer.marks || [];
    return `${marks.filter(Boolean).length} of ${marks.length} recalled`;
  }
  return "";
}

const tidy = (value: string) => (value || "").toLowerCase().normalize("NFKD")
  .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const STOP = new Set(["the", "and", "with", "from", "that", "this", "into", "over", "under", "for", "of", "a", "an", "in", "on", "or"]);
const words = (value: string) => tidy(value).split(" ").filter((w) => w && !STOP.has(w));

/** Which expected items the typed lines already name: a starting point for
 * the learner's own marks, never the verdict. */
export function autoMatchList(items: string[], typed: string): boolean[] {
  const lines = (typed || "").split(/[\n,;]+/).map(tidy).filter(Boolean);
  const used = new Set<number>();
  return items.map((item) => {
    const want = tidy(item);
    const wantWords = words(item);
    const hit = lines.findIndex((line, index) => {
      if (used.has(index)) return false;
      if (line === want || (want.length >= 4 && line.includes(want))) return true;
      if (line.length >= 4 && want.includes(line) && line.length >= 0.6 * want.length) return true;
      if (!wantWords.length) return false;
      const have = new Set(words(line));
      return wantWords.filter((w) => have.has(w)).length / wantWords.length >= 0.6;
    });
    if (hit === -1) return false;
    used.add(hit);
    return true;
  });
}

/** A typed answer against the card's (alternatives split by `|`). */
export function sameAnswer(a: string, b: string): boolean {
  const tidyTyped = (value: string) => (value || "").trim().replace(/\.$/, "").toLowerCase().split(/\s+/).join(" ");
  return (b || "").split("|").map(tidyTyped).filter(Boolean).includes(tidyTyped(a));
}
