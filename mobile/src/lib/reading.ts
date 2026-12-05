// Selecting and copying reading text: what components/ReadingText and
// components/CopyText decide, kept apart from them (they import
// react-native) so the tests read it under plain Node.
//
// - readingRole: where a piece of reading text draws on each platform.
// - splitStyle: a block's style as its words' and its box's.
// - plainText: a PedsHub Markdown text as the words a reader sees, for the
//   Copy of a whole AI answer or explanation. Pictures, figures and
//   interactive widgets are left out (words only); a table's words stay, one
//   row a line with its cells apart by tabs, so it pastes into a note or a
//   spreadsheet as rows and columns.
// - offersCopy: whether a text is long enough for its own Copy button. A
//   short one is selected whole with one long press; the button is for the
//   text that runs over several paragraphs, which no one selection crosses.
// - blockTextStyle: the text style a selectable block (components/Markdown's
//   textgroup) is drawn with, so every run in it has a font size.
import textStyleProps from "@ronradtke/react-native-markdown-display/dist/lib/view/data/textStyleProps";

import { linkify } from "./crossRefs";
import { markdownParser } from "./markdownParser";

/** Where a ReadingText draws: the native text view (a selectable block on
 * a phone) or React Native's own Text (anything else: a run outside a
 * block, the browser build). */
export function readingRole(os: string, selectable: boolean | undefined): "block" | "plain" {
  return (os === "ios" || os === "android") && selectable === true ? "block" : "plain";
}

/** The keys that style the words themselves (everything a Text has that a
 * View has not); any other key (margins, padding, flex, a background, a
 * border) lays out or paints the block's box. */
const WORD_KEYS: ReadonlySet<string> = new Set([
  "color", "fontFamily", "fontSize", "fontStyle", "fontWeight", "fontVariant", "letterSpacing", "lineHeight",
  "textAlign", "textAlignVertical", "textDecorationLine", "textDecorationStyle", "textDecorationColor",
  "textShadowColor", "textShadowOffset", "textShadowRadius", "textTransform", "writingDirection",
  "includeFontPadding", "verticalAlign", "userSelect",
]);

/** A flattened style as the words' part and the box's part (undefined when
 * the style has nothing for the box). */
export function splitStyle(style: Record<string, unknown>): { words: Record<string, unknown>; box: Record<string, unknown> | undefined } {
  const words: Record<string, unknown> = {};
  const box: Record<string, unknown> = {};
  let boxed = false;
  for (const [k, v] of Object.entries(style)) {
    if (v === undefined) continue;
    if (WORD_KEYS.has(k)) words[k] = v;
    else { box[k] = v; boxed = true; }
  }
  return { words, box: boxed ? box : undefined };
}

type Style = Record<string, unknown>;
type StyleIn = Style | null | undefined | false | StyleIn[];

/** A style as one object (React Native's StyleSheet.flatten, for the plain objects Markdown's styles are). */
function flatten(style: StyleIn): Style {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  return style;
}

/**
 * The text style of a block of words (a paragraph's, a heading's, a list
 * item's), from the parts it sits in: the body's size, line height and
 * colour, a heading's own size and weight, and so on, nearest last. It is
 * what the markdown library hands each run of text with no children
 * (`inherited`), worked out the same way, for the block itself.
 *
 * Why the block needs it: each run of a selectable block is a piece of one
 * native text view (components/ReadingText), which takes its style from the
 * block and the runs around it, never from the page's defaults. A run the
 * library draws without `inherited` (a line break inside a paragraph, a
 * named highlight's icon) takes the block's size and ink this way, not a
 * default nobody chose (the text view this replaced drew one at size 0).
 */
export function blockTextStyle(parents: readonly { type: string }[] | undefined, styles: Record<string, StyleIn>): Style {
  const out: Style = {};
  const list = parents || [];
  // From the outermost part (the body) in, so the nearest one wins.
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const type = list[i].type;
    let own = flatten(styles[type]);
    // A list item's words take its list's content style too, as the library's runs do.
    if (type === "list_item") {
      const outer = list[i + 1]?.type;
      own = { ...own, ...flatten(outer === "bullet_list" ? styles.bullet_list_content : outer === "ordered_list" ? styles.ordered_list_content : null) };
    }
    for (const prop of textStyleProps) if (own[prop] !== undefined) out[prop] = own[prop];
  }
  return out;
}

/** Whether a block of words sits in a heading (the markdown library's
 * heading1 to heading6 among its parents): its ReadingText then has the
 * header role, a heading to VoiceOver and TalkBack. */
export function inHeading(parents: readonly { type: string }[] | undefined): boolean {
  return (parents || []).some((p) => /^heading[1-6]$/.test(p.type));
}

/** A text this long (in characters) or longer gets a Copy button: about three sentences. */
export const COPY_FROM_CHARS = 280;

/** Whether a text gets a Copy button of its own. Read from the text as
 * written, not its parsed words, so a screen can ask at every drawing for
 * nothing: Markdown's marks add a few characters at most. */
export const offersCopy = (text: string | null | undefined) => (text || "").trim().length >= COPY_FROM_CHARS;

type Token = { type: string; tag: string; content: string; children: Token[] | null; hidden?: boolean; attrGet?: (name: string) => string | null; info?: string };

/** One inline run's words: text, code and key points as written; links as their words; pictures and widgets left out. */
function inlineWords(tokens: Token[] | null): string {
  let out = "";
  for (const t of tokens || []) {
    // A picture's (or widget's) caption is its own token's children, never these: skipping the token leaves it out.
    if (t.type === "text" || t.type === "code_inline") out += t.content;
    else if (t.type === "softbreak" || t.type === "hardbreak") out += "\n";
  }
  return out;
}

/** A Markdown text (PedsHub's: key points, [[cross-references]]) as plain words, blocks apart by a blank line. */
export function plainText(markdown: string | null | undefined): string {
  const tokens = markdownParser.parse(linkify(markdown || ""), {}) as Token[];
  const blocks: string[] = [];
  // The open lists, innermost last: an ordered one counts its items.
  const lists: { ordered: boolean; n: number }[] = [];
  // The prefix the next paragraph takes: its list item's marker, once.
  let marker = "";
  // Inside a list whose first item is already out: the next items join its block, one a line.
  let inList = false;
  // A table's rows being read: each a list of its cells' words.
  let row: string[] | null = null;
  const rows: string[] = [];
  for (const t of tokens) {
    switch (t.type) {
      // An ordered list counts from its own start (`3.` starts at three).
      case "bullet_list_open": case "ordered_list_open": {
        if (!lists.length) inList = false;
        const start = t.type === "ordered_list_open" ? Number(t.attrGet?.("start")) || 1 : 1;
        lists.push({ ordered: t.type === "ordered_list_open", n: start - 1 });
        break;
      }
      case "bullet_list_close": case "ordered_list_close": lists.pop(); if (!lists.length) inList = false; break;
      case "list_item_open": {
        const list = lists[lists.length - 1];
        if (list) list.n += 1;
        marker = "  ".repeat(Math.max(0, lists.length - 1)) + (list?.ordered ? `${list.n}. ` : "- ");
        break;
      }
      case "tr_open": row = []; break;
      case "tr_close": if (row) rows.push(row.join("\t")); row = null; break;
      case "table_close": blocks.push(rows.splice(0).join("\n")); break;
      case "fence": case "code_block": blocks.push(t.content.replace(/\n$/, "")); break;
      case "inline": {
        const words = inlineWords(t.children).trim();
        if (row) { row.push(words.replace(/\s*\n\s*/g, " ")); break; }
        if (!words && !marker) break;
        // An item's first paragraph takes its marker; a list's items sit one a line, in one block.
        if (marker) {
          const line = marker + words;
          if (inList) blocks[blocks.length - 1] += `\n${line}`;
          else blocks.push(line);
          inList = true;
          marker = "";
          break;
        }
        // A paragraph of its own: a later paragraph of a list's item (a loose
        // list) is indented under its item's words, and the next item starts
        // a block of its own after it, rather than running on into it.
        blocks.push("  ".repeat(lists.length) + words);
        if (lists.length) inList = false;
        break;
      }
      default: break;
    }
  }
  return blocks.filter((b) => b.trim()).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** A question's explanation as Copy takes it: its words, then its key points one a line. */
export function explanationWords(explanation: string | null | undefined, keyPoints?: { text: string }[] | null): string {
  const points = (keyPoints || []).map((k) => k.text.trim()).filter(Boolean);
  return [plainText(explanation), points.length ? `Key points\n${points.map((p) => `- ${p}`).join("\n")}` : ""]
    .filter(Boolean).join("\n\n");
}
