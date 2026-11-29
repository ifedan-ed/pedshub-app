// Decks as the website lists them (frontend/src/utils/deckTree.js): main decks
// with their sub-decks beneath, and a main deck's numbers counting everything
// inside it.
export type DeckNode<D> = { deck: D; depth: number; children: DeckNode<D>[]; parent: DeckNode<D> | null };

type Treeable = { id: number; title: string; parent_id: number | null };

/** The decks as a forest, each parent's children by title. A deck whose
 * parent is not in the list stands at the top rather than being lost. */
export function deckForest<D extends Treeable>(decks: D[]): DeckNode<D>[] {
  const nodes = new Map(decks.map((deck) => [deck.id, { deck, depth: 0, children: [], parent: null } as DeckNode<D>]));
  const roots: DeckNode<D>[] = [];
  for (const node of nodes.values()) {
    const parent = node.deck.parent_id != null ? nodes.get(node.deck.parent_id) : undefined;
    // A loop in the data is broken at the top.
    if (parent && !isAbove(node, parent)) { node.parent = parent; parent.children.push(node); } else roots.push(node);
  }
  const settle = (list: DeckNode<D>[], depth: number) => {
    list.sort((a, b) => (a.deck.title || "").localeCompare(b.deck.title || ""));
    for (const node of list) { node.depth = depth; settle(node.children, depth + 1); }
  };
  settle(roots, 0);
  return roots;
}

function isAbove<D>(node: DeckNode<D>, candidate: DeckNode<D> | null): boolean {
  const seen = new Set<DeckNode<D>>();
  for (let current = candidate; current && !seen.has(current); current = current.parent) {
    if (current === node) return true;
    seen.add(current);
  }
  return false;
}

/** Every node in display order; the children of a closed deck left out. */
export function visibleNodes<D extends Treeable>(roots: DeckNode<D>[], open: Set<number>): DeckNode<D>[] {
  const out: DeckNode<D>[] = [];
  const walk = (list: DeckNode<D>[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children.length && open.has(node.deck.id)) walk(node.children);
    }
  };
  walk(roots);
  return out;
}

/** A number summed over a deck and everything beneath it. */
export function rollUp<D>(node: DeckNode<D>, key: keyof D): number {
  return (Number(node.deck[key]) || 0) + node.children.reduce((sum, child) => sum + rollUp(child, key), 0);
}
