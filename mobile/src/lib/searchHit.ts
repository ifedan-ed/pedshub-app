// The words a search was for, marked in the article it opened, the website's
// way (frontend/src/utils/searchHit.js): each word of the query of three
// letters or more, six at most, longest first; matched whole and in any case;
// and only in the article's text — never in a code span or a picture's or a
// link's address, which are not prose.

// Below this a "word" is a fragment that appears inside half the words on
// the page: "of" would mark itself in "proof".
const SHORTEST = 3;
// A pasted paragraph in the search box shouldn't turn the article yellow.
const MOST_TERMS = 6;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The words of a query that are worth marking, longest first. */
export function termsOf(query?: string | null): string[] {
  const seen = new Set<string>();
  return String(query || "")
    .split(/[^\p{L}\p{N}-]+/u)
    .filter((word) => word.length >= SHORTEST)
    .filter((word) => {
      const key = word.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    // Longest first, so "seizures" wins over "seizure" and the mark covers
    // the whole word rather than its stem.
    .sort((a, b) => b.length - a.length)
    .slice(0, MOST_TERMS);
}

/** A query's words as one pattern, each matched as a whole word (so "rash"
 * is not marked inside "thrash"); null when there is nothing to mark. */
export function hitPattern(query?: string | null): RegExp | null {
  const terms = termsOf(query);
  if (!terms.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(${terms.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

/** A piece of text cut into what is marked and what is not, in order;
 * joined, the pieces are the text as written. */
export function splitHits(text: string, pattern: RegExp | null): { text: string; hit: boolean }[] {
  if (!pattern || !text) return [{ text, hit: false }];
  const out: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), hit: false });
    out.push({ text: match[0], hit: true });
    last = at + match[0].length;
  }
  if (last < text.length || !out.length) out.push({ text: text.slice(last), hit: false });
  return out;
}

type Token = { type: string; content: string; children: Token[] | null };

/** How many marks a parsed text (markdown-it's tokens) gets: its text only.
 * A picture's caption is the picture's own, and a code span is code. */
export function countHits(tokens: Token[], pattern: RegExp | null): number {
  if (!pattern) return 0;
  let count = 0;
  for (const token of tokens) {
    if (token.type !== "inline") continue;
    for (const child of token.children || []) {
      if (child.type === "text") count += splitHits(child.content, pattern).filter((p) => p.hit).length;
    }
  }
  return count;
}
