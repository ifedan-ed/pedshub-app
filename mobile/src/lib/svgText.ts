// The words in a drawing, as the drawing says them.
//
// react-native-svg's parser (its xml.tsx `parse`) keeps a text node exactly as
// it is written in the file: it never turns XML's escapes back into the
// characters they stand for. A figure labelled "Macrolides &amp;
// antimicrobials" (valid SVG, drawn "Macrolides & antimicrobials" by every
// browser) showed "&amp;" on the phone (the Long QT article, 2026-11-28
// walkthrough), and so would "&lt;", "&gt;", "&quot;", "&apos;" and numeric
// references such as "&#8805;" (≥), which figures use for thresholds.
//
// `decodeText` is a middleware for that parser (it runs on the tree after
// parsing and before React elements are made, components/Picture
// SvgPicture), so the escapes are undone in the text alone: done on the file
// beforehand, a "&lt;" would become a "<" the parser reads as a tag. Style and
// script bodies are left as they are (CSS is not XML text; inlineStyles reads
// the style first). Attribute values are left too: nothing in them is drawn.
//
// Plain objects in, plain objects out: no React Native here, so the tests run
// it as it is.

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** One text's escapes undone: the five XML names and numeric references. An
 * unknown name or a reference to no character is left as written. */
export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, ref: string) => {
    if (ref[0] !== "#") return NAMED[ref] ?? whole;
    const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The parser's tree node, as far as this needs it (react-native-svg XmlAST). */
type Node = { tag: string; children: (Node | string)[] };

const RAW = new Set(["style", "script"]);

/** Undo the escapes in every text node of a parsed drawing, in place. */
export function decodeText<T extends Node>(root: T): T {
  const walk = (node: Node) => {
    if (RAW.has(node.tag)) return;
    node.children = node.children.map((child) => (typeof child === "string" ? decodeEntities(child) : (walk(child), child)));
  };
  walk(root);
  return root;
}
