// Where the words being read are in what the article screen draws.
//
// The website finds them in the page's DOM (useReadAlong.js buildIndex:
// the section's text nodes read in order and cut into tokens). React
// Native has no DOM, so the app finds them in the Markdown it draws: each
// row of an article's text is parsed once into the same AST the screen
// renders (the library's own pipeline, `parser`), every node is given a key
// that never changes (`${row}:${n}`, depth first), and that AST is what
// components/Markdown.tsx hands the library to draw (an array is drawn as
// given: the keys stay, so no picture is put up again from nothing). The
// section's text nodes, read in the order they are drawn and cut into the
// website's tokens, are then searched exactly as the website searches its
// page (readAlong.locate).
//
// Skipped, as on the website: pictures and widgets (an `image` node; its
// caption is an attribute), tables (searched per cell instead, as
// readAlongTable does), code blocks. Inline code is text, as the website's
// DOM has it.
//
// Plain under Node (tests/listen-page-text.test.cjs): nothing here imports
// react-native.
import parser from "@ronradtke/react-native-markdown-display/dist/lib/view/parser";
import type { ASTNode } from "@ronradtke/react-native-markdown-display/dist/lib/view/types";

import { widgetNameFor } from "../../components/widgets/widgetPath";
import { linkify } from "../crossRefs";
import { markdownParser } from "../markdownParser";
import { cellRuns, tableRows, type MDNode } from "../markdownTable";
import { tokenize } from "./readAlong";

export type { ASTNode };

// ── the AST, once per text ────────────────────────────────────────────────────

// Recent ASTs by row and text. Two articles open at once (a cross-reference
// opened over another) can share row keys; the text tells them apart.
const MAX_ASTS = 600;
const asts = new Map<string, ASTNode[]>();

/** The AST the screen draws for a row's text, its keys `${row}:${n}`.
 * (`_titles`: only so a caller's memo is made again when a cross-reference's
 * title arrives; linkify reads the titles itself.) */
export function astFor(row: string, text: string | null | undefined, _titles?: number): ASTNode[] {
  const source = linkify(text || "");
  const cacheKey = `${row}\u0000${source}`;
  let ast = asts.get(cacheKey);
  if (!ast) {
    ast = parser(source, (nodes) => nodes as never, markdownParser as never) as unknown as ASTNode[];
    let n = 0;
    const name = (nodes: ASTNode[]) => nodes.forEach((node) => {
      node.key = `${row}:${n}`;
      n += 1;
      name(node.children || []);
    });
    name(ast);
    asts.set(cacheKey, ast);
    if (asts.size > MAX_ASTS) asts.delete(asts.keys().next().value as string);
  }
  return ast;
}

// ── a section's text ──────────────────────────────────────────────────────────

/** One run of text the screen draws, in drawing order. `start` is where it
 * begins in its block's text (for placing a sentence within a tall block);
 * its tokens are `tokens[t0]` up to, not including, `tokens[t1]`. */
export type TextNode = { key: string; row: string; block: number; text: string; start: number; t0: number; t1: number };
export type SectionToken = { t: string; node: number; s: number; e: number };
export type TableText = { key: string; row: string; block: number; cells: string[][] };
export type ElementRef = { key: string; row: string; block: number };
export type BlockRef = { row: string; block: number; chars: number };

export type SectionText = {
  nodes: TextNode[];
  tokens: SectionToken[];
  byKey: Map<string, number>;
  /** The section's tables, figures and widgets, each in the order the server numbers them. */
  tables: TableText[];
  figures: (ElementRef & { src: string })[];
  widgets: ElementRef[];
  blocks: BlockRef[];
};

/** What a section's text is drawn from: a plain run (a heading, the
 * article's title, its summary) or a row of Markdown. */
export type Part = { kind: "plain"; row: string; key: string; text: string } | { kind: "markdown"; row: string; text: string };

/** A table cell's text, as Markdown.tsx's TableCell draws it (its runs, pictures left out). */
export function cellText(cell: MDNode | undefined): string {
  return cellRuns(cell).filter((run) => !run.image).map((run) => run.text).join("");
}

/** Every cell of a table node, row 0 the header, as the server counts them. */
export function tableCells(table: MDNode): string[][] {
  const { header, body } = tableRows(table);
  return [header, ...body].map((row) => row.map(cellText));
}

const SKIPPED = new Set(["fence", "code_block", "html_block", "html_inline"]);

export function sectionText(parts: Part[]): SectionText {
  const out: SectionText = { nodes: [], tokens: [], byKey: new Map(), tables: [], figures: [], widgets: [], blocks: [] };
  const addNode = (key: string, row: string, block: number, text: string, blockRef: BlockRef) => {
    const index = out.nodes.length;
    const t0 = out.tokens.length;
    for (const token of tokenize(text)) out.tokens.push({ t: token.t, node: index, s: token.s, e: token.e });
    out.nodes.push({ key, row, block, text, start: blockRef.chars, t0, t1: out.tokens.length });
    out.byKey.set(key, index);
    blockRef.chars += text.length;
  };
  for (const part of parts) {
    if (part.kind === "plain") {
      const blockRef = { row: part.row, block: 0, chars: 0 };
      out.blocks.push(blockRef);
      addNode(part.key, part.row, 0, part.text || "", blockRef);
      continue;
    }
    const ast = astFor(part.row, part.text);
    ast.forEach((top, block) => {
      const blockRef = { row: part.row, block, chars: 0 };
      out.blocks.push(blockRef);
      const walk = (node: ASTNode) => {
        if (SKIPPED.has(node.type)) return;
        if (node.type === "text" || node.type === "code_inline") {
          addNode(node.key, part.row, block, node.content || "", blockRef);
          return;
        }
        if (node.type === "image") {
          const src = node.attributes?.src || "";
          if (widgetNameFor(src)) out.widgets.push({ key: node.key, row: part.row, block });
          else out.figures.push({ key: node.key, row: part.row, block, src });
          return;
        }
        if (node.type === "table") {
          out.tables.push({ key: node.key, row: part.row, block, cells: tableCells(node as unknown as MDNode) });
          return;
        }
        (node.children || []).forEach(walk);
      };
      walk(top);
    });
  }
  return out;
}

/** The figure a sentence is about: the first drawn from exactly the
 * address the server names (article_speech.page_src, the markdown's own
 * spelling with what the renderer percent-encodes encoded). Nothing named
 * so: no outline, rather than a guess. */
export function figureFor(text: SectionText, kind: string, ref: { src?: string; n?: number } | null | undefined): ElementRef | null {
  if (kind === "figure") return ref?.src ? text.figures.find((f) => f.src === ref.src) || null : null;
  if (kind === "widget") return text.widgets[ref?.n ?? -1] || null;
  if (kind === "table") return text.tables[ref?.n ?? -1] || null;
  return null;
}
