// The website's frontend/src/utils/streamMarkdown.js, for the app (AI Mode's
// answer as it is written, src/app/(app)/ai.tsx). Keep the two the same: a
// fix in one belongs in the other (and in PedsHub Tools'
// public/js/assistant/streamMarkdown.js, which its phone app shares).
//
// Markdown while it is still being written: AI Mode's answer as it streams
// in.
//
// Two questions are answered here, both on plain text, so they are tested
// without a screen (tests/ai-stream.test.cjs):
//
// - markdownBlocks: where the answer can be cut into blocks that are
//   finished and will never change, so each is rendered once and kept while
//   the last block keeps growing;
// - readyMarkdown: how much of that last, unfinished block can be shown as it
//   will look when it is finished.
//

/** `maths`: hold back unfinished $…$, \(…\), $$…$$ and \[…\] too (off in AI Mode, which draws no maths). */
export type StreamOptions = { maths?: boolean };

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const PIPE_LED = /^\s*\|/;
// A line that is only the start of a block: a marker with nothing after it.
const BARE_MARK = /^\s*(?:[-*+]|\d{1,3}[.)]?|#{1,6}|>|-{2,}|\*{2,}|_{2,}|=+)\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
// A list item, or a line indented as a list item's continuation.
const LIST_ITEM = /^\s{0,3}(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;
const INDENTED = /^\s{2,}\S/;
const CODE_INDENT = /^(?: {4}|\t)/;
// A reference definition ("[1]: https://…") or a footnote ("[^1]: …"): either
// is read by the whole document, so a text that has one is never cut.
const DEFINITION = /^\s{0,3}\[[^\]\n]+\]:/;
// Display maths opening a line ($$ or \[), as maths renderers read it.
const MATH_BLOCK = /^\s{0,3}(\$\$|\\\[)/;

/**
 * Whether a line opens or closes a code fence, given the fence now open
 * (null when none). A fence closes only on the same character, at least as
 * long, with nothing after it: a ```` block may show ``` inside it.
 */
function fenceAfter(line: string, open: string | null): string | null {
  let m = FENCE.exec(line);
  if (!m) return open;
  if (!open) return m[1];
  let closes = m[1][0] === open[0] && m[1].length >= open.length && !line.slice(line.indexOf(m[1]) + m[1].length).trim();
  return closes ? null : open;
}

/**
 * The display maths a line leaves open, given what was open before it
 * ('$$', '\\[' or null). An opener at the start of a line that does not
 * close on the same line stays open until a later line closes it, blank lines
 * included, which is how maths renderers (KaTeX's markdown rules) read it.
 */
function mathAfter(line: string, open: string | null): string | null {
  if (open) {
    let close = open === '$$' ? '$$' : '\\]';
    return line.indexOf(close) === -1 ? open : null;
  }
  let m = MATH_BLOCK.exec(line);
  if (!m) return null;
  let rest = line.slice(line.indexOf(m[1]) + m[1].length);
  return rest.indexOf(m[1] === '$$' ? '$$' : '\\]') === -1 ? m[1] : null;
}

/**
 * The offsets where the text can be cut into blocks that render exactly as
 * they do in the whole text: just past a blank line, outside a code fence or
 * a display-maths block, where nothing after the line belongs to the block
 * before it.
 *
 * Only a line that has ended counts: the text's last line is still being
 * written, so an empty last line (the text ends with "\n") is the next line
 * not yet begun, not a blank line. Counting it cut a half-written table off
 * as a paragraph and put the cut one character past the end of the text.
 *
 * A blank line inside a list (between loose items, or before an item's
 * indented second paragraph) is the list's own; so is a blank line inside an
 * indented code block. Such a line is cut at once the line after it shows it
 * is not a continuation, which its first characters usually do: "> Never" or
 * "Admit" can only start a new block. Only while that line could still turn
 * into a list item or an indented line ("", "  ", "1", "-") does the cut
 * wait. Waiting for the whole line drew a blockquote after a list inside the
 * list's block until its first line ended, then moved it into a block of its
 * own, where it faded in a second time. A text with a reference definition is
 * never cut.
 */
export function blockCuts(text: string | null | undefined, options?: StreamOptions): number[] {
  let maths = !!(options && options.maths);
  let src = String(text || '');
  let lines = src.split('\n');
  let cuts: number[] = [];
  let fence: string | null = null;
  let math: string | null = null;
  let offset = 0;
  let blockStart = 0;       // the line the current block began on
  for (let i = 0; i < lines.length - 1; i++) {   // the last line has not ended
    let line = lines[i];
    if (!fence && !math && DEFINITION.test(line)) return [];
    if (fence) fence = fenceAfter(line, fence);
    else if (math) math = mathAfter(line, math);
    else if (FENCE.test(line)) fence = fenceAfter(line, null);
    else if (maths && MATH_BLOCK.test(line)) math = mathAfter(line, null);
    else if (!line.trim()) {
      let next = nextFilled(lines, i);
      let cut = offset + line.length + 1;
      if (next !== -1 && !continuesBlock(lines, blockStart, i, next)) {
        cuts.push(cut);
        blockStart = next;
      } else if (next === -1) {
        // Nothing after the blank line has ended yet. What comes may still
        // belong to the block (a list's next item): wait for it, unless the
        // block could not continue past a blank line at all, or the line
        // being written already shows it does not.
        let writing = lines.length - 1;
        if (!canContinue(lines, blockStart, i) ||
          (!mayStillContinue(lines[writing]) && !continuesBlock(lines, blockStart, i, writing))) {
          cuts.push(cut);
          blockStart = writing;
        }
      }
    }
    offset += line.length + 1; // the \n that split() removed
  }
  return cuts;
}

/** How much of `text` is in finished blocks, as a length (`from` when none past it). */
export function settledLength(text: string, from: number, options?: StreamOptions): number {
  let cuts = blockCuts(text, options);
  let best = from || 0;
  for (let i = 0; i < cuts.length; i++) if (cuts[i] > best) best = cuts[i];
  return best;
}

/** The text in its blocks: whole blocks, then the last one, still growing. */
export function markdownBlocks(text: string | null | undefined, options?: StreamOptions): string[] {
  let src = String(text || '');
  let cuts = blockCuts(src, options);
  let out: string[] = [];
  let from = 0;
  cuts.forEach(function (cut: number) { out.push(src.slice(from, cut)); from = cut; });
  if (from < src.length || !out.length) out.push(src.slice(from));
  return out;
}

// The first line after `i` with something on it that has ended, or -1.
function nextFilled(lines: string[], i: number): number {
  for (let f = i + 1; f < lines.length - 1; f++) if (lines[f].trim()) return f;
  return -1;
}

// A line still being written that may yet turn out to be a list item or an
// indented line: nothing but spaces so far, or a list marker without the
// space after it ("-", "12", "3."). Anything else has already said what it
// is. (A "-" may also become a rule, and "12" a number; the cut then waits
// one or two characters more.)
const MAY_BE_ITEM = /^\s{0,3}(?:[-*+]|\d{1,9}[.)]?)$/;
function mayStillContinue(line: string): boolean {
  return !line.trim() || MAY_BE_ITEM.test(line);
}

// Whether a block that began at line `start` may carry on past the blank line
// at `blank`: a list, or an indented code block.
function canContinue(lines: string[], start: number, blank: number): boolean {
  for (let b = start; b < blank; b++) if (LIST_ITEM.test(lines[b])) return true;
  let prev = lines[blank - 1] || '';
  return CODE_INDENT.test(prev);
}

/**
 * Whether the blank line at `blank` sits inside one block rather than between
 * two, from both sides of it: a list item after it continues a list only if
 * the block before it is one. Looking forward alone rejected the boundary
 * between a sentence and the list it introduces, which is most of what an
 * answer writes.
 */
function continuesBlock(lines: string[], start: number, blank: number, next: number): boolean {
  let after = lines[next];
  let before = lines[blank - 1] || '';
  if (CODE_INDENT.test(before) && CODE_INDENT.test(after)) return true;
  if (!LIST_ITEM.test(after) && !INDENTED.test(after)) return false;
  for (let b = start; b < blank; b++) if (LIST_ITEM.test(lines[b])) return true;
  return false;
}

/**
 * The part of the text that is ready to be shown.
 *
 * Half of a construct is not that construct: a table row without its last
 * pipe is a line of pipes, a bold run without its closing ** is two
 * asterisks, a link without its `)` is brackets. Shown as they arrive they
 * flash as raw syntax and then snap into shape. So the unfinished end of the
 * text is held back until it is finished, and appears formatted:
 *
 * - a table until it has its header, its rule and a body row, then a row at a
 *   time, each once whole;
 * - a bold, italic, struck or code run until it closes, a link until its `)`,
 *   an HTML tag until its `>`;
 * - with `maths`, an equation until it closes: $…$ and \(…\) within their
 *   line, $$…$$ and \[…\] wherever they close;
 * - a list marker, heading mark or rule with nothing after it yet;
 * - a code fence until it closes.
 *
 * What came before the unfinished end is never held, and a finished text is
 * returned as it is (less trailing white space).
 */
export function readyMarkdown(text: string | null | undefined, options?: StreamOptions): string {
  let maths = !!(options && options.maths);
  let source = String(text || '');
  let lines = source.split('\n');
  // Ended: the text's last line is finished (an empty line follows it).
  let ended = lines.length > 1 && lines[lines.length - 1] === '';
  if (ended) lines.pop();

  // An open code fence: everything from it waits for it to close.
  let fence: string | null = null;
  let openAt = -1;
  lines.forEach(function (line: string, i: number) {
    let was = fence;
    fence = fenceAfter(line, fence);
    if (!was && fence) openAt = i;
  });
  if (fence) { lines = lines.slice(0, openAt); ended = true; }

  // The last line is the one being written, unless it has ended.
  let last = lines.length - 1;
  if (!ended && last >= 0 && BARE_MARK.test(lines[last])) lines[last] = '';

  // A table at the end: shown from its first body row, a whole row at a time.
  let start = lines.length;
  while (start > 0 && PIPE_LED.test(lines[start - 1])) start -= 1;
  if (start < lines.length) {
    let table = lines.slice(start);
    let rule = -1;
    for (let r = 1; r < table.length; r++) {
      if (TABLE_RULE.test(table[r]) && TABLE_ROW.test(table[r - 1])) { rule = r; break; }
    }
    let keep = 0;
    if (rule !== -1) {
      for (let t = rule + 1; t < table.length; t++) {
        // A row is whole once the line after it has begun (or the text ended).
        let whole = TABLE_ROW.test(table[t]) && (t < table.length - 1 || ended);
        if (whole) keep = t + 1;
        else break;
      }
    }
    lines = lines.slice(0, start).concat(keep > rule + 1 ? table.slice(0, keep) : []);
  }

  let out = lines.join('\n');
  if (maths) {
    let display = openDisplayMath(out);
    if (display.open !== -1) out = out.slice(0, display.open);
    out = out.slice(0, unfinishedInline(out, true, display.end, ended));
  } else {
    out = out.slice(0, unfinishedInline(out, false, 0, ended));
  }
  return out.replace(/\s+$/, '');
}

/**
 * Display maths ($$…$$ or \[…\]) not yet closed: where the open one begins
 * (-1 when none), and where the last closed one ends, past which the inline
 * pass may start. Code (fenced or `inline`) is not maths, so it is skipped.
 * Open fences were cut off before this runs; a closed one is stepped over.
 */
function openDisplayMath(text: string): { open: number; end: number } {
  let open = -1;
  let close = '';
  let end = 0;
  let fence: string | null = null;
  let lineStart = true;
  for (let i = 0; i < text.length; i++) {
    if (lineStart) {
      let eol = text.indexOf('\n', i);
      let line = text.slice(i, eol === -1 ? text.length : eol);
      let after = fenceAfter(line, fence);
      if (fence || after) {           // a fence line, or code inside a fence
        fence = after;
        i = eol === -1 ? text.length : eol;
        continue;
      }
    }
    let c = text[i];
    lineStart = c === '\n';
    if (open !== -1) {
      if (text.startsWith(close, i)) { open = -1; end = i + close.length; i += close.length - 1; }
      continue;
    }
    if (c === '\\') {
      if (text[i + 1] === '[') { open = i; close = '\\]'; i += 1; }
      else i += 1;                     // an escaped character, \$ among them
      continue;
    }
    if (c === '`') {
      let run = 1;
      while (text[i + run] === '`') run += 1;
      let shut = text.indexOf('`'.repeat(run), i + run);
      if (shut !== -1) i = shut + run - 1;
      else i += run - 1;
      continue;
    }
    if (c === '$' && text[i + 1] === '$') { open = i; close = '$$'; i += 1; }
  }
  return { open: open, end: end };
}

/**
 * Where the text's unfinished inline construct begins (its length when there
 * is none): a ** or * or _ or ~~ run, or a `code` span, not yet closed, a
 * link not yet whole, an HTML tag without its `>`, or with `maths` an inline
 * equation not yet closed. Only the last paragraph is looked at (from `from`
 * when display maths ends later): none of these spans a blank line.
 *
 * `ended`: the last line has ended, so an equation still open on it never
 * will close ($ and \( do not span lines): it was a dollar sign.
 */
function unfinishedInline(text: string, maths: boolean, from: number, ended: boolean): number {
  let start = Math.max(text.lastIndexOf('\n\n') + 1, from || 0);
  let opens: [string, number][] = [];       // [delimiter, index]
  let link = -1;        // where an unfinished [link begins
  let held = -1;        // where an unfinished code span, tag or equation begins
  let i = start;
  while (i < text.length && held === -1) {
    let c = text[i];
    let eol = text.indexOf('\n', i);
    let lastLine = eol === -1 && !ended;
    if (c === '\\') {
      let n = text[i + 1];
      if (maths && (n === '(' || n === '[')) {
        let closer = n === '(' ? '\\)' : '\\]';
        let shut = text.indexOf(closer, i + 2);
        // \( closes within its line, \[ anywhere after (openDisplayMath has
        // already cut an unclosed one).
        if (shut !== -1 && (n === '[' || eol === -1 || shut < eol)) { i = shut + 2; continue; }
        if (n === '(' && !lastLine) { i += 2; continue; }
        held = i;
        break;
      }
      let chem = maths ? /^\\(?:ce|pu)\{/.exec(text.slice(i, i + 4)) : null;
      if (chem) {
        let brace = text.indexOf('}', i + 4);
        if (brace !== -1 && (eol === -1 || brace < eol)) { i = brace + 1; continue; }
        if (lastLine) { held = i; break; }
        i += 4;
        continue;
      }
      i += 2;
      continue;
    }
    if (c === '`') {
      let run = 1;
      while (text[i + run] === '`') run += 1;
      let close = text.indexOf('`'.repeat(run), i + run);
      if (close === -1) { held = i; break; }
      i = close + run;
      continue;
    }
    if (maths && c === '$') {
      if (text[i + 1] === '$') {
        let dd = text.indexOf('$$', i + 2);
        if (dd === -1) { held = i; break; }
        i = dd + 2;
        continue;
      }
      let after = text[i + 1];
      // A $ with nothing after it yet may open an equation; one before a space
      // is a dollar sign (maths renderers read it so).
      if (after === undefined) { held = i; break; }
      if (/\s/.test(after)) { i += 1; continue; }
      let dollar = text.indexOf('$', i + 1);
      let line = eol === -1 ? text.length : eol;
      if (dollar !== -1 && dollar < line) { i = dollar + 1; continue; }
      if (lastLine) { held = i; break; }
      i += 1;
      continue;
    }
    if (c === '<' && /[A-Za-z/!]/.test(text[i + 1] || '') && lastLine && text.indexOf('>', i) === -1) {
      held = i;
      break;
    }
    if (c === '<' && i === text.length - 1 && !ended) { held = i; break; }
    if (c === '[') {
      let end = linkEnd(text, i);
      if (end === -1) { if (link === -1) link = i; i += 1; continue; }
      i = end;
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      let len = 1;
      while (text[i + len] === c) len += 1;
      let before = i === 0 ? '\n' : text[i - 1];
      let next = text[i + len] === undefined ? '' : text[i + len];
      // A list marker ("* ") or a lone star between spaces ("2 * 3") is not
      // emphasis; neither is an underscore inside a word (snake_case), nor a
      // single tilde (~5 mg).
      let lineStart = before === '\n' || /^\s*$/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i));
      let listMark = c === '*' && len === 1 && lineStart && next === ' ';
      let loose = /\s/.test(next) && (/\s/.test(before) || before === '\n');
      let inWord = c === '_' && /\w/.test(before) && /\w/.test(next);
      let tilde = c === '~' && len === 1;
      if (!listMark && !loose && !inWord && !tilde) {
        let kind = c.repeat(Math.min(len, c === '~' ? 2 : 3));
        let top = opens.length ? opens[opens.length - 1] : null;
        // It closes the run open before it, or opens one (a run at the very
        // end opens one: what follows it has not arrived).
        if (top && top[0] === kind && !/\s/.test(before)) opens.pop();
        else if (!/\s/.test(next)) opens.push([kind, i]);
      }
      i += len;
      continue;
    }
    i += 1;
  }
  let cut = text.length;
  if (held !== -1) cut = held;
  if (link !== -1 && link < cut) cut = link;
  if (opens.length && opens[0][1] < cut) cut = opens[0][1];
  return cut;
}

/** Where a [text](url) or [text] that begins at i ends, or -1 if it has not yet. */
function linkEnd(text: string, i: number): number {
  let depth = 0;
  let j = i;
  for (; j < text.length; j += 1) {
    if (text[j] === '\\') { j += 1; continue; }
    if (text[j] === '[') depth += 1;
    else if (text[j] === ']') { depth -= 1; if (depth === 0) break; }
  }
  if (j >= text.length) return -1;
  if (text[j + 1] !== '(') {
    // A bracket that is not a link, unless the ( may be coming next.
    return j + 1 === text.length ? -1 : j + 1;
  }
  let close = text.indexOf(')', j + 2);
  return close === -1 ? -1 : close + 1;
}

/**
 * The blocks to draw for `text`, the answer so far: every finished block as
 * it is (less the blank lines after it, which draw nothing), then the
 * growing last block cut back to what of it is ready ('' while none is).
 *
 * A finished block's text never changes again, so its drawing is kept
 * (ai.tsx draws each block once, Markdown being memoised on its text) and only the last block is
 * parsed and drawn again as the answer grows: a paint costs the same at the
 * end of a long answer as at its start.
 */
export function liveBlocks(text: string | null | undefined, options?: StreamOptions): string[] {
  let blocks = markdownBlocks(text, options);
  let last = blocks.length - 1;
  return blocks.map(function (block: string, i: number) { return i === last ? readyMarkdown(block, options) : block.replace(/\s+$/, ''); });
}

/**
 * The citations the answer has made so far, in the order it first made
 * them, from the sources its searches found: the order the kept message
 * numbers them in, so a number never changes once it is on the screen.
 */
export function citedSoFar<T extends { marker: string }>(text: string | null | undefined, sources: T[] | null | undefined): T[] {
  const byMarker = new Map((sources || []).map(source => [source.marker, source]))
  const out: T[] = []
  const seen = new Set<string>()
  for (const m of String(text || '').matchAll(/\[\[(?:article|section|question|card|pubmed):[A-Za-z0-9#_-]+\]\]/g)) {
    const source = byMarker.get(m[0])
    if (source && !seen.has(m[0])) {
      seen.add(m[0])
      out.push(source)
    }
  }
  return out
}
