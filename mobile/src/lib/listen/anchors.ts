// The drawn blocks of an article's text, by `${row}:b${index}` (each
// top-level block of a row of Markdown, components/Markdown.tsx's `body`
// rule; a heading, the title or the summary as block 0 of its row), for
// Listen's following to measure where the lit text is on the screen
// (app/(app)/article/[ref].tsx). A block scrolled out of the list's window
// is not drawn, and not here.
import type { View } from "react-native";

const blocks = new Map<string, View>();
const refs = new Map<string, (view: View | null) => void>();

/** A callback ref for the block `id`: the same function every time, so React never calls it needlessly. */
export function anchorRef(id: string): (view: View | null) => void {
  let ref = refs.get(id);
  if (!ref) {
    ref = (view: View | null) => {
      if (view) blocks.set(id, view);
      else blocks.delete(id);
    };
    refs.set(id, ref);
  }
  return ref;
}

export const anchor = (id: string) => blocks.get(id) || null;
