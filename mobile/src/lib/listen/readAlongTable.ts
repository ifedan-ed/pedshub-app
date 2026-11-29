// Read-along inside a table: which row, which cell, which word. The
// website's own functions (frontend/src/components/listen/readAlongTable.js)
// without the DOM: the app's cells are found by the table's place in the
// section and the cell's [row, column] (lib/listen/pageText), never by
// what is drawn. tests/listen-parity.test.cjs runs both on the same inputs.
//
// A table is read row by row (backend services/article_speech.table_rows):
// the row's label, then each other cell after its column's header. Each
// word of a row comes with a fifth entry, `[row, column]`, the cell it was
// said for: row 0 is the header row (a header said as a prefix), then the
// body rows in order. The row's sentences carry `{ n, row }` as their ref:
// the section's n-th table, and the row.
import { tokenize, type MapPiece, type Token } from "./readAlong";

function findRun(tokens: { t: string }[], wanted: string[], from: number): number {
  for (let i = from; i <= tokens.length - wanted.length; i += 1) {
    let ok = true;
    for (let k = 0; k < wanted.length; k += 1) {
      if (tokens[i + k].t !== wanted[k]) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

export type CellFind = { at: [number, number]; first: number; last: number } | null;

/**
 * For each word of a piece that is in a table: `{ at: [row, column],
 * first, last }`, its tokens among that cell's, or null. Found in order
 * within each cell of each sentence, so "RVH" in "RAD, RVH" is the second
 * of two when it is said second. `tokensOf(at)` gives the cell's tokens.
 */
export function locateCells(piece: MapPiece | null | undefined, tokensOf: (at: [number, number]) => Token[] | null | undefined): CellFind[] {
  const cursor = new Map<string, number>();
  return (piece?.words || []).map((word) => {
    const at = word[4];
    const shown = word[3];
    if (!Array.isArray(at) || shown == null) return null;
    const tokens = tokensOf(at);
    const wanted = tokenize(shown).map((t) => t.t);
    if (!tokens?.length || !wanted.length) return { at, first: -1, last: -1 };
    const key = `${word[2]}:${at[0]}:${at[1]}`;
    const from = cursor.get(key) || 0;
    let found = findRun(tokens, wanted, from);
    if (found < 0) found = findRun(tokens, wanted, 0);
    if (found < 0) return { at, first: -1, last: -1 };
    cursor.set(key, found + wanted.length);
    return { at, first: found, last: found + wanted.length - 1 };
  });
}

const sameCell = (a: unknown, b: [number, number]) => Array.isArray(a) && a[0] === b[0] && a[1] === b[1];

/**
 * Where a tap on a cell reads from: `{ piece, word }` in a section's pieces.
 *
 * A body cell: the start of the sentence it is said in, header prefix and
 * all. A cell with nothing said (empty, or a dash): the start of its row. A
 * header cell: the table's lead-in, or its first row when a caption above
 * the table was the lead-in.
 */
export function cellHit(pieces: MapPiece[] | null | undefined, n: number, row: number, col: number): { piece: number; word: number } | null {
  let rowStart: { piece: number; word: number } | null = null;
  let tableStart: { piece: number; word: number } | null = null;
  let firstRow: { piece: number; word: number } | null = null;
  const list = pieces || [];
  for (let p = 0; p < list.length; p += 1) {
    const piece = list[p];
    const words = piece?.words || [];
    for (let w = 0; w < words.length; w += 1) {
      const word = words[w];
      const [, , kind, ref] = piece.sentences?.[word[2]] || [];
      if (kind !== "table" || ref?.n !== n) continue;
      if (ref.row == null) {
        if (!tableStart) tableStart = { piece: p, word: w };
        continue;
      }
      if (!firstRow) firstRow = { piece: p, word: w };
      if (ref.row !== row) continue;
      if (!rowStart) rowStart = { piece: p, word: w };
      if (row > 0 && sameCell(word[4], [row, col])) {
        // Back to the start of its sentence: "Pulmonary blood flow: decreased".
        let start = w;
        while (start > 0 && words[start - 1][2] === word[2]) start -= 1;
        return { piece: p, word: start };
      }
    }
  }
  if (row === 0) return tableStart || firstRow;
  return rowStart;
}

/**
 * How far a table's own scroll box should move sideways to show a cell, as
 * the new scroll offset, or null when the cell is already in sight. The
 * cell's start is kept a little in from the box's edge. Boxes are
 * `{ left, right, width }` in the same coordinates.
 */
export function cellScrollLeft(boxRect: { left: number; right: number; width: number } | null,
  cellRect: { left: number; right: number; width: number } | null, scrollLeft: number, margin = 12): number | null {
  if (!boxRect || !cellRect) return null;
  if (cellRect.left >= boxRect.left && cellRect.right <= boxRect.right) return null;
  const wider = cellRect.width > boxRect.width - margin * 2;
  if (cellRect.left < boxRect.left || wider) {
    return Math.max(0, scrollLeft + (cellRect.left - boxRect.left) - margin);
  }
  return Math.max(0, scrollLeft + (cellRect.right - boxRect.right) + margin);
}
