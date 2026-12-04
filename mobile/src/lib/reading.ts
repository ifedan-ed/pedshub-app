// Selecting and copying reading text: what components/ReadingText and
// components/CopyText decide, kept apart from them (they import
// react-native) so the tests read it under plain Node.
//
// - readingRole: where a piece of reading text draws on each platform.
// - plainText: a PedsHub Markdown text as the words a reader sees, for the
//   Copy of a whole AI answer or explanation. Pictures, figures and
//   interactive widgets are left out (words only); a table's words stay, one
//   row a line with its cells apart by tabs, so it pastes into a note or a
//   spreadsheet as rows and columns.
// - offersCopy: whether a text is long enough for its own Copy button. A
//   short one is selected whole with one long press; the button is for the
//   text that runs over several paragraphs, which no one selection crosses.
import { linkify } from "./crossRefs";
import { markdownParser } from "./markdownParser";

/** Where a ReadingText draws: a selectable block's text view (the iPhone), a run inside one, or React Native's own Text. */
export function readingRole(os: string, insideBlock: boolean, selectable: boolean | undefined): "block" | "run" | "plain" {
  if (os !== "ios") return "plain";
  if (insideBlock) return "run";
  return selectable === true ? "block" : "plain";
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
        const line = marker + words;
        if (marker && inList) blocks[blocks.length - 1] += `\n${line}`;
        else blocks.push(line);
        if (marker) inList = true;
        marker = "";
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
