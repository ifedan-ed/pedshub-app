// Table layout. The same fix Clinical Tools' chat already has (its own
// mobile/src/lib/markdownTable.ts) and the owner asked AI Mode's table to
// match: scroll sideways rather than squeeze — one horizontal-scroll
// wrapper per table, columns at their natural content width (never equal
// flex:1 shares, which is what the library's own default th/td styling
// always falls back to — see Markdown.tsx's `table` rule for why that can't
// be fixed through the `style` prop), a sensible minimum so a short column
// stays tappable, and a maximum beyond which a cell wraps at word
// boundaries instead of stretching the row forever, except that a single
// unbreakable word is never cut mid-word to stay under that maximum (see
// estimateColumnWidths' word floor, below). A browser's table layout does
// this by measuring every cell; React Native has no such pass, so this
// estimates a column's width from its longest cell's character count —
// deterministic (no flicker, no onLayout round trip) and close enough that
// it reads as a table, not a list of mismatched boxes. Pure and
// framework-free so it is testable without a renderer; Markdown.tsx is the
// only caller.
//
// Two things differ from Tools' version, both because PedsHub's own
// markdown-it pipeline differs from the assistant chat's: PedsHub's
// citations are already plain "[3]" text by the time a message reaches this
// parser (ai.tsx's CITATION regex runs first, well before Markdown ever
// sees it), so there is no citation-chip node type here at all — a citation
// inside a cell is ordinary text and flows inline for free, same as any
// other word. What PedsHub does have that Tools doesn't is `==highlight==`
// key points (lib/highlights.ts's keyPointsPlugin, a `mark` node carrying
// its kind in `sourceMeta`), so cellRuns carries a highlight mark through
// instead, for Markdown.tsx's TableCell to colour the same way its `mark`
// rule already does outside a table.

import { HIGHLIGHT_BY_KEY } from "./highlights";

/** The shape this module actually reads off an AST node — a subset of the
 * markdown-display library's ASTNode, kept framework-free so fixtures here
 * don't need that library's types. `attributes.style` is markdown-it's own
 * column-alignment markup (from `:---:`/`---:`), set on every th/td in that
 * column; `sourceMeta` is only ever read off a `mark` node — keyPointsPlugin
 * sets `token.meta = {kind}`, and tokensToAST carries it through unchanged. */
export type MDNode = {
  type: string;
  content?: string;
  attributes?: Record<string, string>;
  children?: MDNode[];
  sourceMeta?: { kind?: string } | null;
};

/** One inline run of a table cell's content: a highlighted key point, an
 * image, or plain text with the marks collected from its ancestor
 * strong/em/code_inline/s nodes. */
export type CellRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  highlight?: string; // a lib/highlights.ts HIGHLIGHT_BY_KEY key, or "" for the plain yellow key point
  image?: { uri: string; alt: string };
};

/** A cell's content, flattened to the runs it renders — always from a single
 * shared Text, so a key point or a trailing citation number flows at the end
 * of the sentence instead of wrapping onto a line of its own. `th`/`td`
 * cells and their `inline` child all recurse the same way; only the
 * mark-setting nodes (strong/em/s/mark), the leaf nodes (text/code_inline/
 * breaks) and the image leaf differ. */
export function cellRuns(node: MDNode | undefined, mark: Omit<CellRun, "text"> = {}): CellRun[] {
  if (!node) return [];
  switch (node.type) {
    case "text":
      return node.content ? [{ ...mark, text: node.content }] : [];
    case "code_inline":
      return [{ ...mark, code: true, text: node.content || "" }];
    case "softbreak":
    case "hardbreak":
      return [{ ...mark, text: " " }];
    case "strong":
      return (node.children || []).flatMap((c) => cellRuns(c, { ...mark, bold: true }));
    case "em":
      return (node.children || []).flatMap((c) => cellRuns(c, { ...mark, italic: true }));
    case "s":
      return (node.children || []).flatMap((c) => cellRuns(c, { ...mark, strike: true }));
    // lib/highlights.ts's keyPointsPlugin: a `==phrase==` is a `mark` node
    // (mark_open/mark_close around the phrase's own tokens), its kind —
    // "" for the plain yellow key point, or one of HIGHLIGHT_BY_KEY's keys
    // — carried in `sourceMeta`, exactly as Markdown.tsx's own `mark` rule
    // reads it outside a table.
    // A named one starts with its icon, once, as its own run: drawn once
    // however many bold or italic pieces the phrase has, and counted in the
    // column's width like any other text.
    case "mark": {
      const kind: string = node.sourceMeta?.kind || "";
      const icon = HIGHLIGHT_BY_KEY[kind]?.icon;
      const runs = (node.children || []).flatMap((c) => cellRuns(c, { ...mark, highlight: kind }));
      return icon ? [{ ...mark, highlight: kind, text: `${icon} ` }, ...runs] : runs;
    }
    case "link":
      return (node.children || []).flatMap((c) => cellRuns(c, mark));
    // A figure or a widget placeholder in a cell: left for Markdown.tsx's
    // TableCell to tell apart (a widget needs its own component and must
    // never be requested as a picture — see widgets/widgetPath.ts) and to
    // render (a real figure needs the sign-in token AuthImage carries) —
    // this only extracts the address and alt text, same as the app's own
    // `image` rule does for a picture anywhere else.
    case "image":
      return [{ ...mark, text: "", image: { uri: node.attributes?.src || "", alt: node.content || "" } }];
    default:
      return (node.children || []).flatMap((c) => cellRuns(c, mark));
  }
}

/** A cell's plain text, for width estimation only — every run's text, marks
 * dropped. */
export function cellPlainText(node: MDNode | undefined): string {
  return cellRuns(node)
    .map((r) => r.text)
    .join("");
}

/** The header cells and body rows of a `table` AST node's own children
 * (thead > tr > th*, tbody > tr* > td*) — each entry is the cell node itself,
 * one level above its `inline` content, so a caller can get both its plain
 * text and its runs from the same node. */
export function tableRows(table: MDNode): { header: MDNode[]; body: MDNode[][] } {
  const thead = (table.children || []).find((n) => n.type === "thead");
  const tbody = (table.children || []).find((n) => n.type === "tbody");
  const header = thead?.children?.[0]?.children || [];
  const body = (tbody?.children || []).map((tr) => tr.children || []);
  return { header, body };
}

/** A column's alignment, from markdown-it's own `:---:`/`---:` markup —
 * every th/td in that column carries the same `style="text-align:…"`
 * attribute (set by markdown-it's table rule itself), so any one cell in the
 * column answers it. Left is the default: markdown-it emits no style
 * attribute for it at all. */
export function cellAlign(node: MDNode | undefined): "left" | "center" | "right" {
  const m = /text-align:\s*(left|right|center)/.exec(node?.attributes?.style || "");
  return (m?.[1] as "left" | "right" | "center") || "left";
}

export const TABLE_COL_MIN = 72; // a one/two-word header still reads comfortably, not squeezed
export const TABLE_COL_MAX = 220; // beyond this a cell wraps at spaces rather than stretching the row
const CHAR_PX = 6.6; // ~ a 12px cell font's average glyph advance; Markdown.tsx scales this to its own cell font size
const CELL_PAD_PX = 20; // the cell's own left+right padding (Markdown.tsx's table.cell)

/** The widest single word in a cell's text, in estimated pixels — a column
 * must be at least this wide, maximum or no maximum, because a word with no
 * space in it has nowhere to wrap: force it into a narrower column and the
 * text wraps mid-word instead ("hypochlorem" / "ic"), which word-wrapped
 * prose must never do. Not a concern for most cells (TABLE_COL_MAX is wide
 * enough for any ordinary word), only for an unbroken run like a long drug
 * name or a URL. */
function longestWordPx(text: string, charPx: number): number {
  return (text || "").split(/\s+/).reduce((widest, word) => Math.max(widest, word.length * charPx), 0);
}

/**
 * A width per column index, from every row's longest cell in that column —
 * the closest a character-count estimate gets to a browser's own auto table
 * layout without a measurement pass. `rows` is header-then-body so a wide
 * header also holds its column open. The maximum caps an ordinary cell's
 * width, but never below what its own longest unbreakable word needs.
 */
export function estimateColumnWidths(
  rows: string[][],
  opts: { min?: number; max?: number; charPx?: number; padPx?: number } = {},
): number[] {
  const min = opts.min ?? TABLE_COL_MIN;
  const max = opts.max ?? TABLE_COL_MAX;
  const charPx = opts.charPx ?? CHAR_PX;
  const padPx = opts.padPx ?? CELL_PAD_PX;
  const columns = rows.reduce((n, row) => Math.max(n, row.length), 0);
  const widths = new Array(columns).fill(min);
  const wordFloors = new Array(columns).fill(0);
  rows.forEach((row) => {
    row.forEach((cell, i) => {
      const natural = Math.ceil((cell || "").length * charPx) + padPx;
      if (natural > widths[i]) widths[i] = natural;
      const wordFloor = Math.ceil(longestWordPx(cell, charPx)) + padPx;
      if (wordFloor > wordFloors[i]) wordFloors[i] = wordFloor;
    });
  });
  return widths.map((w, i) => Math.max(min, wordFloors[i], Math.min(max, w)));
}
