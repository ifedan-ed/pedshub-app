// Highlights with a meaning, as the website draws them
// (frontend/src/utils/highlights.js and keyPoints.js): `==key point==` is the
// yellow highlighter, and `=={red-flag} bilious vomiting==` is one of five
// marks with a fixed meaning, each with an icon so the colour is never the
// only thing that says it.
// Both themes' colours are the website's (utils/highlights.js), each mark
// painting its own ground and ink so it holds 4.5:1 on any page.
export type HighlightLook = { bg: string; fg: string; edge: string };
export type Highlight = { key: string; label: string; icon: string; meaning: string; light: HighlightLook; dark: HighlightLook };

export const HIGHLIGHTS: Highlight[] = [
  { key: "red-flag", label: "Red flag", icon: "⚠", meaning: "A danger sign or must-not-miss finding",
    light: { bg: "#fee2e2", fg: "#7f1d1d", edge: "#dc2626" }, dark: { bg: "#4c0d0d", fg: "#fecaca", edge: "#f87171" } },
  { key: "first-line", label: "First-line", icon: "①", meaning: "The first-line treatment or first step",
    light: { bg: "#dbeafe", fg: "#1e3a8a", edge: "#2563eb" }, dark: { bg: "#172554", fg: "#bfdbfe", edge: "#60a5fa" } },
  { key: "avoid", label: "Avoid", icon: "⊘", meaning: "Contraindicated, or a common error to avoid",
    light: { bg: "#f3e8ff", fg: "#581c87", edge: "#9333ea" }, dark: { bg: "#3b0764", fg: "#e9d5ff", edge: "#c084fc" } },
  { key: "key-number", label: "Key number", icon: "#", meaning: "A threshold, dose or number worth memorising",
    light: { bg: "#fef3c7", fg: "#78350f", edge: "#b45309" }, dark: { bg: "#422006", fg: "#fde68a", edge: "#fbbf24" } },
  { key: "mechanism", label: "Mechanism", icon: "⚙", meaning: "The mechanism: why it happens",
    light: { bg: "#ccfbf1", fg: "#134e4a", edge: "#0d9488" }, dark: { bg: "#042f2e", fg: "#99f6e4", edge: "#2dd4bf" } },
];

export const HIGHLIGHT_BY_KEY: Record<string, Highlight> = Object.fromEntries(HIGHLIGHTS.map((h) => [h.key, h]));

/**
 * The plain key point's colours (.rich-text mark.key-point), the same in both
 * themes as on the website: it is a yellow highlighter, and sets its own ink.
 */
export const KEY_POINT = { bg: "#fde68a", fg: "#422006" };

/** A key point: `==` and a phrase of up to 400 characters on one line. */
export const KEY = /==(?!=)([^\n=]{1,400}?)==/;
/** A name in braces straight after `==`. */
export const NAMED = /^\{([a-z-]{1,24})\}\s*/;

const USED = /==\{([a-z-]{1,24})\}/g;

/** The highlight kinds a piece of text uses, in the fixed order. */
export function highlightsIn(...texts: (string | null | undefined)[]): Highlight[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of (text || "").matchAll(USED)) if (HIGHLIGHT_BY_KEY[match[1]]) found.add(match[1]);
  }
  return HIGHLIGHTS.filter((h) => found.has(h.key));
}

/** A key point split into its kind (a named highlight, or "" for yellow) and words. */
export function keyPoint(phrase: string): { kind: string; words: string } {
  const named = NAMED.exec(phrase);
  if (named && HIGHLIGHT_BY_KEY[named[1]]) return { kind: named[1], words: phrase.slice(named[0].length) };
  return { kind: "", words: phrase };
}

/** markdown-it: `==…==` as a `mark` token carrying its kind in `meta`. */
export function keyPointsPlugin(md: any) {
  md.inline.ruler.before("emphasis", "key_point", (state: any, silent: boolean) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) return false;
    const match = KEY.exec(state.src.slice(start, state.posMax));
    if (!match || match.index !== 0) return false;
    if (!silent) {
      const { kind, words } = keyPoint(match[1]);
      const open = state.push("mark_open", "mark", 1);
      open.markup = "==";
      open.meta = { kind };
      const max = state.posMax;
      state.pos = start + 2 + (match[1].length - words.length);
      state.posMax = start + 2 + match[1].length;
      state.md.inline.tokenize(state);
      state.posMax = max;
      const close = state.push("mark_close", "mark", -1);
      close.markup = "==";
    }
    state.pos = start + match[0].length;
    return true;
  });
}

const WIKI_LINK = /\[\[(?:(\d+)(?:#([A-Za-z0-9_-]+))?\|([^\]]+)|([^\]|]+?)(?:\|([a-z0-9-]+))?)\]\]/g;
const DECK_LINK = /\[\[deck:(\d+)(?:\|([^\]]+))?\]\]/g;

/** Cross-references reduced to the words written (RichText's plainWikiText):
 * a question face never shows a live link that could give the answer away. */
export function plainWikiText(text?: string | null): string {
  return (text || "")
    .replace(DECK_LINK, (_m, _id, label) => (label || "Cards").trim())
    .replace(WIKI_LINK, (_m, _id, _section, idLabel, label) => (idLabel || label || "").trim());
}
