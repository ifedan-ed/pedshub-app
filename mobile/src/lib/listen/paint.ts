// The read-along's store: what is lit, section by section, for the drawn
// text to read. The website paints Ranges with the CSS Highlight API and
// never touches its DOM (highlighter.js); the app has no Ranges, so each run
// of text the screen draws (components/listen/SpokenText) asks this store
// what part of it is lit, and is drawn again only when that answer changes
// — a few runs per word, never the whole article.
//
// The rules are the website's (useReadAlong.js `paint`):
// - prose or a heading: the sentence in soft yellow, and the word in a
//   stronger one only when the clip has its own timings (spaced by length it
//   would run ahead or lag; the sentence says enough);
// - a figure, a widget or a table's lead-in: the whole element outlined;
// - a table's row: the row tinted, the cell being said as a sentence is, the
//   word in it when timed.
// Words not found are skipped; the sentence around them still lights.
//
// A tap on a sentence reads from its start (W41): each run is cut where its
// sentences begin (`segmentsFor`), and a tap on a part jumps there.
import { loadMap, mapNow, subscribe as onMaps } from "./maps";
import { figureFor, type SectionText } from "./pageText";
import { locate, sentenceStarts, timed, tokenize, wordAt, wordTimes, type MapPiece, type SectionMap, type Token } from "./readAlong";
import { cellHit, locateCells, type CellFind } from "./readAlongTable";
import type { ReadPosition } from "./engine";

type Located = ([number, number] | null)[][];
type Entry = {
  map: SectionMap;
  text: SectionText;
  version: number;
  located: Located;
  /** For each token: the word (piece, index) it belongs to, or the last before it. */
  wordOfToken: ({ piece: number; word: number } | null)[];
  cells: Map<string, { located: CellFind[]; tokens: Map<string, Token[]> }>;
};

/** Where following should bring into view: a block of a row, and how far down it the lit line is. */
export type Target = { row: string; block: number; fraction: number; table?: { key: string; col: number } };

type Lit = {
  section: string | null;
  /** Text node key → "s-e" (the sentence's part of it) and "|ws-we" (the word's). */
  nodes: Map<string, string>;
  element: string | null;
  row: { table: string; row: number } | null;
  cell: { table: string; r: number; c: number; word: [number, number] | null } | null;
  target: Target | null;
};

const empty = (): Lit => ({ section: null, nodes: new Map(), element: null, row: null, cell: null, target: null });

let on = false;
let articleId = 0;
let order: string[] = [];
let textOf: (sectionId: string) => SectionText | null = () => null;
let onJump: ((sectionIndex: number, piece: number, seconds: number) => void) | null = null;
let lit: Lit = empty();
let reading: string | null = null;
let lastKey: string | null = null;
let lastPos: ReadPosition | null = null;
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
let offMaps: (() => void) | null = null;

function tell(section: string | null) {
  const run = (set?: Set<() => void>) => set?.forEach((fn) => { try { fn(); } catch { /* the listener's own */ } });
  if (section) run(listeners.get(section));
  run(listeners.get("*"));
}
function tellAll() {
  listeners.forEach((set) => set.forEach((fn) => { try { fn(); } catch { /* the listener's own */ } }));
}

/** Drawn text (by section, or "*" for every change) asks to be told. */
export function subscribe(section: string, fn: () => void): () => void {
  let set = listeners.get(section);
  if (!set) listeners.set(section, (set = new Set()));
  set.add(fn);
  return () => { set!.delete(fn); };
}

/** Listen started on an article: its order of sections, and where each section's text is. */
export function begin(o: {
  articleId: number; order: string[]; textOf: (sectionId: string) => SectionText | null;
  onJump: (sectionIndex: number, piece: number, seconds: number) => void;
}) {
  on = true;
  articleId = o.articleId;
  order = o.order;
  textOf = o.textOf;
  onJump = o.onJump;
  entries.clear();
  lit = empty();
  lastKey = null;
  lastPos = null;
  reading = null;
  offMaps?.();
  // A map or a piece's timings arrived: paint again with what is known now,
  // and let the text cut itself at its sentences.
  offMaps = onMaps(() => {
    lastKey = null;
    if (lastPos) show(lastPos);
    tellAll();
  });
  tellAll();
}

/** Listening stopped: nothing lit, nothing tappable. */
export function end() {
  on = false;
  onJump = null;
  offMaps?.();
  offMaps = null;
  entries.clear();
  lit = empty();
  reading = null;
  lastKey = null;
  lastPos = null;
  tellAll();
}

/** The screen's text changed under it (a redraw with new rows): found again. */
export function textChanged() {
  entries.clear();
  lastKey = null;
  if (lastPos) show(lastPos);
  tellAll();
}

export const listening = () => on;

/** The section being read (its title gets the bar), from the engine's onSection. */
export function setReading(section: string | null) {
  if (reading === section) return;
  reading = section;
  tell("*");
}
export const readingSection = () => reading;

function entryFor(section: string): Entry | null {
  const map = mapNow(articleId, section);
  const text = textOf(section);
  if (!map || !text) return null;
  let entry = entries.get(section);
  if (!entry || entry.map !== map || entry.text !== text || entry.version !== map.pieces.length) {
    const located = locate(text, map.pieces);
    const wordOfToken: Entry["wordOfToken"] = new Array(text.tokens.length).fill(null);
    // wordForToken for every token at once: the last word starting at or before it.
    const starts: { at: number; piece: number; word: number }[] = [];
    located.forEach((words, piece) => words.forEach((span, word) => { if (span) starts.push({ at: span[0], piece, word }); }));
    let k = 0;
    let best: { piece: number; word: number } | null = null;
    for (let t = 0; t < text.tokens.length; t += 1) {
      while (k < starts.length && starts[k].at <= t) { best = { piece: starts[k].piece, word: starts[k].word }; k += 1; }
      wordOfToken[t] = best;
    }
    entry = { map, text, version: map.pieces.length, located, wordOfToken, cells: new Map() };
    entries.set(section, entry);
  }
  return entry;
}

function tableCellsOf(entry: Entry, piece: number, n: number) {
  const key = `${piece}:${n}`;
  let found = entry.cells.get(key);
  if (!found) {
    const table = entry.text.tables[n];
    const tokens = new Map<string, Token[]>();
    const tokensOf = (at: [number, number]) => {
      const k = `${at[0]}:${at[1]}`;
      if (!tokens.has(k)) tokens.set(k, tokenize(table?.cells?.[at[0]]?.[at[1]] || ""));
      return tokens.get(k)!;
    };
    found = { located: table ? locateCells(entry.map.pieces[piece], tokensOf) : [], tokens };
    if (table) entry.map.pieces[piece]?.words?.forEach((w) => { if (Array.isArray(w[4])) tokensOf(w[4]); });
    entry.cells.set(key, found);
  }
  return found;
}

/** Lights what `pos` is saying; null puts every light out. */
export function show(pos: ReadPosition | null) {
  if (!on) return;
  const before = lit.section;
  if (!pos) {
    lit = empty();
    lastKey = null;
    lastPos = null;
    tell(before);
    return;
  }
  lastPos = pos;
  if (pos.sectionId) loadMap(articleId, pos.sectionId);
  const entry = entryFor(pos.sectionId);
  const piece: MapPiece | undefined = entry?.map.pieces[pos.piece];
  if (!entry || !piece?.words?.length) {
    // Not known yet (the map is on its way): nothing lit in the old section.
    if (before && before !== pos.sectionId) { lit = { ...empty(), section: pos.sectionId }; lastKey = null; tell(before); }
    return;
  }
  const times = wordTimes(piece, pos.duration > 0 ? pos.duration : piece.duration);
  const word = Math.max(0, wordAt(times, pos.time));
  const isTimed = timed(piece);
  const key = `${pos.sectionId}:${pos.piece}:${word}:${isTimed ? 1 : 0}`;
  if (key === lastKey && !pos.preview) return;
  lastKey = key;
  const next = empty();
  next.section = pos.sectionId;
  const sentence = piece.words[word][2];
  const [, , kind, ref] = piece.sentences?.[sentence] || [];
  const text = entry.text;
  if (kind === "table" && ref?.row != null) {
    // A table's row: the row lit, the cell being said more strongly, and
    // the word in it when the voice's own timing says which it is.
    const table = text.tables[ref.n ?? -1];
    if (table) {
      const cells = tableCellsOf(entry, pos.piece, ref.n!);
      const at = piece.words[word][4];
      const found = cells.located[word];
      let wordRange: [number, number] | null = null;
      if (Array.isArray(at) && found && found.first >= 0 && isTimed) {
        const tokens = cells.tokens.get(`${at[0]}:${at[1]}`) || [];
        if (tokens[found.first] && tokens[found.last]) wordRange = [tokens[found.first].s, tokens[found.last].e];
      }
      next.row = { table: table.key, row: ref.row };
      next.cell = Array.isArray(at) ? { table: table.key, r: at[0], c: at[1], word: wordRange } : null;
      const rows = Math.max(1, table.cells.length);
      next.target = { row: table.row, block: table.block, fraction: Math.min(1, ref.row / rows), table: { key: table.key, col: Array.isArray(at) ? at[1] : 0 } };
    }
  } else if (kind && kind !== "text" && kind !== "title") {
    const element = figureFor(text, kind, ref);
    next.element = element?.key || null;
    if (element) next.target = { row: element.row, block: element.block, fraction: 0 };
  } else {
    const spans = entry.located[pos.piece] || [];
    const inSentence = piece.words.map((w, i) => (w[2] === sentence ? spans[i] : null)).filter(Boolean) as [number, number][];
    if (inSentence.length) {
      const a = inSentence[0][0];
      const b = inSentence[inSentence.length - 1][1];
      // The word itself only when its timing is the voice's own.
      const span = spans[word];
      const w = span && isTimed ? span : null;
      const ka = text.tokens[a].node;
      const kb = text.tokens[b].node;
      for (let k = ka; k <= kb; k += 1) {
        const node = text.nodes[k];
        const s = k === ka ? text.tokens[a].s : 0;
        const e = k === kb ? text.tokens[b].e : node.text.length;
        let value = `${s}-${e}`;
        if (w) {
          const wa = text.tokens[w[0]];
          const wb = text.tokens[w[1]];
          if (k >= wa.node && k <= wb.node) {
            const ws = k === wa.node ? wa.s : 0;
            const we = k === wb.node ? wb.e : node.text.length;
            value += `|${ws}-${we}`;
          }
        }
        next.nodes.set(node.key, value);
      }
      const first = text.nodes[ka];
      const block = text.blocks.find((bl) => bl.row === first.row && bl.block === first.block);
      const at = first.start + text.tokens[a].s;
      next.target = { row: first.row, block: first.block, fraction: block && block.chars > 0 ? Math.min(1, at / block.chars) : 0 };
    }
  }
  lit = next;
  tell(before && before !== next.section ? before : null);
  tell(next.section);
}

// ── what drawn text asks ──────────────────────────────────────────────────────

/** A run of text's part of the light: "" when unlit, else "s-e" and maybe "|ws-we". */
export function nodeLit(section: string, key: string): string {
  return on && lit.section === section ? lit.nodes.get(key) || "" : "";
}

/** For SpokenText's useSyncExternalStore: changes whenever what it draws would. */
export function nodeSnapshot(section: string, key: string): string {
  if (!on) return "";
  return `${mapNow(articleId, section) ? "t" : "-"}${nodeLit(section, key)}`;
}

export function elementLit(section: string, key: string): boolean {
  return on && lit.section === section && lit.element === key;
}

/** A table cell's part: "" unlit, "row" (its row is being read), "cell", or
 * "cell:ws-we" with the word's characters in the cell's text. A table's
 * lead-in outlines the whole table instead (elementLit). */
export function cellLit(section: string, table: string, r: number, c: number): string {
  if (!on || lit.section !== section) return "";
  if (lit.cell && lit.cell.table === table && lit.cell.r === r && lit.cell.c === c) {
    return lit.cell.word ? `cell:${lit.cell.word[0]}-${lit.cell.word[1]}` : "cell";
  }
  if (lit.row && lit.row.table === table && lit.row.row === r) return "row";
  return "";
}

export function rowLit(section: string, table: string, r: number): boolean {
  return on && lit.section === section && !!lit.row && lit.row.table === table && lit.row.row === r;
}

export const target = () => lit.target;
export const litSection = () => lit.section;

/** Where a run of text starts a new sentence: the cut offsets, and for each
 * part the (piece, time) it reads from. Empty while the section's map has
 * not come, or for text no word was found in. */
export function segmentsFor(section: string, key: string): { start: number; piece: number; time: number }[] {
  if (!on) return [];
  const entry = entryFor(section);
  const node = entry?.text.byKey.get(key);
  if (!entry || node == null) return [];
  const parts: { start: number; piece: number; time: number }[] = [];
  let lastSentence = "";
  const { t0, t1 } = entry.text.nodes[node];
  for (let t = t0; t < t1; t += 1) {
    const token = entry.text.tokens[t];
    const hit = entry.wordOfToken[t];
    if (!hit) continue;
    const piece = entry.map.pieces[hit.piece];
    const sentence = piece?.words?.[hit.word]?.[2];
    if (sentence == null) continue;
    const id = `${hit.piece}:${sentence}`;
    if (id === lastSentence) continue;
    lastSentence = id;
    const startWord = sentenceStarts(piece)[sentence] ?? hit.word;
    const time = wordTimes(piece, piece.duration)[startWord]?.[0] || 0;
    // The first part takes the run's opening (the words before its first
    // token belong to the sentence it starts in).
    parts.push({ start: parts.length ? token.s : 0, piece: hit.piece, time });
  }
  return parts;
}

/** A tap on a part of a run: read from the start of its sentence. */
export function tapSegment(section: string, part: { piece: number; time: number }) {
  const index = order.indexOf(section);
  if (index >= 0) onJump?.(index, part.piece, part.time);
}

/** A tap on a run whose section's map has not come yet (a section not read
 * so far): the map is fetched (text only), then it reads from the run's
 * first sentence, as the website's click waits for the map. */
export async function tapNode(section: string, key: string) {
  if (!on) return;
  await loadMap(articleId, section);
  const parts = segmentsFor(section, key);
  if (parts.length) tapSegment(section, parts[0]);
}

/** A tap on a table's cell (W41): a body cell from its sentence, an empty
 * one from its row, a header from the table's lead-in. */
export async function tapCell(section: string, table: string, r: number, c: number) {
  if (!on) return;
  if (!mapNow(articleId, section)) await loadMap(articleId, section);
  const entry = entryFor(section);
  if (!entry) return;
  const n = entry.text.tables.findIndex((tb) => tb.key === table);
  if (n < 0) return;
  const hit = cellHit(entry.map.pieces, n, r, c);
  if (!hit) return;
  const piece = entry.map.pieces[hit.piece];
  const index = order.indexOf(section);
  if (index >= 0) onJump?.(index, hit.piece, wordTimes(piece, piece.duration)[hit.word]?.[0] || 0);
}

/** Whether a section's map is here (a tap can be turned into a place). */
export const ready = (section: string) => on && !!mapNow(articleId, section);
