// PedsHub's cross-references ([[slug]], [[Label|slug]], [[288|Label]]) as the
// Markdown links the app opens itself, and the article titles a bare
// [[slug]] reads as. Kept apart from components/Markdown.tsx (which imports
// react-native) so Listen's read-along (lib/listen/pageText) reads an
// article's text exactly as the screen draws it.

// Article titles by slug and id, filled from the library list, so a bare
// [[slug]] reads as the article's title rather than its address. A text drawn
// before the list came is drawn again when a title it names arrives or
// changes, and only then: the list is read again every minute.
const titles = new Map<string, string>();
let titlesLearnt = 0;
const titleListeners = new Set<() => void>();

export function learnArticleTitles(list: { id: number; slug: string; title: string }[]) {
  let changed = false;
  for (const a of list) {
    for (const key of [a.slug, String(a.id)]) {
      if (titles.get(key) === a.title) continue;
      titles.set(key, a.title);
      changed = true;
    }
  }
  if (!changed) return;
  titlesLearnt += 1;
  titleListeners.forEach((l) => l());
}

export const onTitles = (l: () => void) => {
  titleListeners.add(l);
  return () => { titleListeners.delete(l); };
};
export const titlesNow = () => titlesLearnt;

function labelFor(ref: string): string {
  return titles.get(ref) || ref.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

// [[slug]], [[Label|slug]], [[288|Label]], [[264#section|Label]], [[deck:7|Label]].
const WIKI_LINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/** One cross-reference's parts: the words a reader sees and the article it
 * names (none for a deck, which the app links nowhere). */
function partsOf(a: string, b?: string): { label: string; ref: string | null } {
  if (a.startsWith("deck:")) return { label: (b || "").trim() || "flashcards", ref: null };
  const left = a.trim();
  const right = (b || "").trim();
  if (!right) { const ref = left.split("#")[0]; return { label: labelFor(ref), ref }; }
  if (/^\d+(#.*)?$/.test(left)) return { label: right, ref: left.split("#")[0] };
  return { label: left, ref: right.split("#")[0] };
}

/** PedsHub's cross-references -> Markdown links the app opens itself:
 * [[slug]], [[Label|slug]], and by id [[288|Label]] or [[264#section|Label]].
 * A figure written as a link to a picture ([caption](/uploads/x.svg)) is
 * shown as the picture with its caption. */
export function linkify(text: string): string {
  return (text || "")
    .replace(WIKI_LINK, (_m, a: string, b?: string) => {
      const { label, ref } = partsOf(a, b);
      return ref == null ? label : `[${label}](pedshub-article:${encodeURIComponent(ref)})`;
    })
    .replace(/(^|[^!])\[([^\]]+)\]\((\/uploads\/[^)\s]+\.(?:svg|png|jpe?g|webp|gif))\)/gi, "$1![$2]($3)");
}

/** The same cross-references reduced to the words a reader sees, as the
 * website's plainWikiText: for a summary inside something already tappable
 * (a list row, a card), where a link of its own would take the tap meant for
 * the row. `[[404|vulvovaginitis]]` reads "vulvovaginitis". */
export const plainWikiText = (text: string | null | undefined): string =>
  (text || "").replace(WIKI_LINK, (_m, a: string, b?: string) => partsOf(a, b).label);

/** A summary or search snippet as one plain line for a row: its
 * cross-references as their words, and no HTML or Markdown marks. */
export const plainLine = (text: string | null | undefined): string =>
  plainWikiText(text).replace(/<[^>]+>/g, "").replace(/[*_#>`]/g, "");
