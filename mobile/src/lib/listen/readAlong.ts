// Read-along: which word is being said, and where it is in the text. The
// website's own maths (frontend/src/components/listen/readAlong.js) without
// its DOM half: the app finds the words in the Markdown it draws
// (lib/listen/pageText), not in a page. tests/listen-parity.test.cjs runs
// the website's functions beside these on the same inputs.
//
// The server sends each piece of a section as a map (`/listen/.../map`):
// `words` are [start, end, sentence, shown, cell?], spoken character
// offsets into the piece and the text the page shows for them ("P-A-C-O-2"
// said, "PaCO2" shown; null for a figure, table lead-in or widget);
// `sentences` are [start, end, kind, ref]; `times` are [start, end] seconds
// per word once the clip has been transcribed, or null, and then the words
// are spaced by their characters over the clip's real length.

export type MapWord = [number, number, number, string | null, ([number, number] | null)?];
export type SentenceRef = { src?: string; n?: number; row?: number } | null;
export type MapSentence = [number, number, string, SentenceRef];
export type MapPiece = {
  chars?: number;
  words?: MapWord[];
  sentences?: MapSentence[];
  times?: [number, number][] | null;
  duration?: number | null;
  source?: string | null;
  made?: boolean;
};
export type SectionMap = { title?: string; count?: number; pieces: MapPiece[] };
export type Token = { t: string; s: number; e: number };

// ── tokens ────────────────────────────────────────────────────────────────────

/** Punctuation and marks that are never a token on either side. */
const PUNCT = /[\s.,;:!?'"‘’“”()[\]{}\-–—/\\*_`#|~^<>]/u;
const WORDCH = /[\p{L}\p{N}]/u;

/**
 * `text` as tokens: runs of letters and digits, lower-cased, and any other
 * symbol that is not punctuation on its own (`≥`, `×`, `=`). NFKC first, so
 * `O₂` and `O2` are the same token.
 */
export function tokenize(text: string | null | undefined): Token[] {
  const out: Token[] = [];
  const source = String(text || "");
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (WORDCH.test(ch)) {
      let j = i + 1;
      while (j < source.length && WORDCH.test(source[j])) j += 1;
      out.push({ t: source.slice(i, j).normalize("NFKC").toLowerCase(), s: i, e: j });
      i = j;
    } else if (PUNCT.test(ch) || ch === "=" || ch === "+" || ch === "%") {
      // `=` and `+` are read as words ("equals", "plus") but are shown only
      // sometimes as they are; a percent sign follows its number.
      if (ch === "=" || ch === "+") out.push({ t: ch, s: i, e: i + 1 });
      i += 1;
    } else {
      const code = source.codePointAt(i) || 0;
      const width = code > 0xffff ? 2 : 1;
      out.push({ t: source.slice(i, i + width).normalize("NFKC").toLowerCase(), s: i, e: i + width });
      i += width;
    }
  }
  return out;
}

/** How far ahead of the last find a word may be looked for, in tokens. */
export const WINDOW = 60;

function findRun(tokens: { t: string }[], wanted: string[], from: number, window = WINDOW): number {
  const end = Math.min(tokens.length - wanted.length, from + window);
  for (let i = from; i <= end; i += 1) {
    let ok = true;
    for (let k = 0; k < wanted.length; k += 1) {
      if (tokens[i + k].t !== wanted[k]) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

/**
 * Where each word of each piece of a section is among `index.tokens`:
 * `[pieceIndex][wordIndex] = [firstToken, lastToken]` or null.
 *
 * In order, each from where the last was found, so a word that appears twice
 * is found where it is being said. A word whose tokens are not all there in a
 * row (the page and the speech disagree about it) is looked for by its first
 * token, then given up on.
 */
export function locate(index: { tokens: { t: string }[] }, pieces: MapPiece[] | null | undefined): ([number, number] | null)[][] {
  const tokens = index.tokens;
  let cursor = 0;
  return (pieces || []).map((piece) => (piece?.words || []).map((word) => {
    const shown = word[3];
    if (shown == null) return null;
    const wanted = tokenize(shown).map((token) => token.t);
    if (!wanted.length) return null;
    let at = findRun(tokens, wanted, cursor);
    if (at >= 0) {
      cursor = at + wanted.length;
      return [at, at + wanted.length - 1] as [number, number];
    }
    at = findRun(tokens, wanted.slice(0, 1), cursor);
    if (at >= 0 && wanted.length > 1) {
      cursor = at + 1;
      return [at, at] as [number, number];
    }
    return null;
  }));
}

/** The word of a piece whose tokens include `token`, or the last one before it. */
export function wordForToken(located: ([number, number] | null)[][], token: number): { piece: number; word: number } | null {
  let found: { piece: number; word: number } | null = null;
  located.forEach((words, piece) => words.forEach((span, word) => {
    if (!span) return;
    if (span[0] <= token) found = { piece, word };
  }));
  return found;
}

// ── time ──────────────────────────────────────────────────────────────────────

/** Speech runs about fifteen characters a second at normal speed. */
export const CHARS_PER_SECOND = 15;

/**
 * [start, end] seconds for each word of a piece: its own timings when the
 * clip has been transcribed, otherwise spaced by characters over `duration`.
 */
export function wordTimes(piece: MapPiece | null | undefined, duration?: number | null): [number, number][] {
  if (Array.isArray(piece?.times) && piece.times.length === (piece.words || []).length) return piece.times;
  const chars = piece?.chars || 1;
  const length = duration && duration > 0 ? duration : chars / CHARS_PER_SECOND;
  return (piece?.words || []).map(([s, e]) => [(length * s) / chars, (length * e) / chars] as [number, number]);
}

/** Whether the words' own timings are known, rather than guessed. */
export const timed = (piece: MapPiece | null | undefined) =>
  Array.isArray(piece?.times) && piece.times.length === (piece?.words || []).length;

/** The word being said at `t`: the last to have started. -1 before the first. */
export function wordAt(times: [number, number][], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid][0] <= t + 0.02) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** The first word of each sentence of a piece. */
export function sentenceStarts(piece: MapPiece | null | undefined): number[] {
  const starts: number[] = [];
  (piece?.words || []).forEach((word, index) => {
    if (starts[word[2]] === undefined) starts[word[2]] = index;
  });
  return starts;
}

export type Line = { lengths: number[]; starts: number[]; total: number };

/**
 * How long each piece of a section is, and where each starts, in seconds.
 * A piece heard or timed has its real length; one not yet made is guessed
 * from its characters at `rate` characters a second.
 */
export function timeline(pieces: MapPiece[] | null | undefined, known: Record<number, number> = {}, rate = CHARS_PER_SECOND): Line {
  const lengths = (pieces || []).map((piece, index) => {
    if (known[index] > 0) return known[index];
    if (piece?.duration && piece.duration > 0) return piece.duration;
    return (piece?.chars || 0) / rate;
  });
  const starts: number[] = [];
  let total = 0;
  lengths.forEach((length) => { starts.push(total); total += length; });
  return { lengths, starts, total };
}

/** A time in the section, as a piece and a time in that piece. */
export function pieceAt(line: Line, seconds: number): { piece: number; offset: number } {
  if (!line.lengths.length) return { piece: 0, offset: 0 };
  const t = Math.max(0, Math.min(seconds, line.total));
  for (let i = line.lengths.length - 1; i >= 0; i -= 1) {
    if (t >= line.starts[i]) {
      return { piece: i, offset: Math.min(t - line.starts[i], Math.max(0, line.lengths[i] - 0.05)) };
    }
  }
  return { piece: 0, offset: 0 };
}

/** The characters-per-second a clip that has played showed. */
export function measuredRate(piece: MapPiece | null | undefined, duration: number): number | null {
  if (!(duration > 0) || !(piece?.chars && piece.chars > 0)) return null;
  const rate = piece.chars / duration;
  return rate > 4 && rate < 40 ? rate : null;
}

/** `83` → "1:23". */
export function clock(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
