// Table layout, matching Clinical Tools' chat (its own
// mobile/tests/markdown-table-parity.test.cjs): natural column widths, a
// word never broken mid-word, column alignment respected, and a citation
// flowing inline at the end of the cell's text rather than on a line of its
// own. PedsHub's own pipeline differs from the assistant chat's in exactly
// the two ways lib/markdownTable.ts's own comment explains: a citation here
// is already plain "[3]" text (ai.tsx's CITATION regex runs before Markdown
// ever parses it, so there is no citation-chip node type to test), and
// PedsHub has `==highlight==` key points instead (lib/highlights.ts), which
// this exercises in their place. This runs the *real* pipeline Markdown.tsx
// drives — the app's markdown-it instance (keyPointsPlugin installed) plus
// tokensToAST — on tables with a key point, a citation and an image, to pin
// the exact AST shape lib/markdownTable.ts's walk assumes; and exercises
// lib/markdownTable.ts's pure functions — cellRuns, cellPlainText, cellAlign,
// tableRows, estimateColumnWidths — against that real AST and against
// constructed fixtures for the width and alignment rules the owner asked for
// by name.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const MarkdownIt = require('markdown-it');

const tokensToAST = require('@ronradtke/react-native-markdown-display/dist/lib/view/util/tokensToAST.js').default;
const { keyPointsPlugin } = require('../src/lib/highlights.ts');
const { tableRows, cellRuns, cellPlainText, cellAlign, estimateColumnWidths, TABLE_COL_MIN, TABLE_COL_MAX } = require('../src/lib/markdownTable.ts');

// Markdown.tsx's own parser: createMarkdownIt({ plugins: [keyPointsPlugin] }).
// createMarkdownIt just wraps `new MarkdownIt(...).use(plugin)` for each of
// the library's own default options, which keyPointsPlugin does not change,
// so a plain instance with the same plugin parses identically.
const md = new MarkdownIt().use(keyPointsPlugin);

/** The `table` AST node Markdown.tsx's own pipeline really produces for this
 * markdown: md.parse, then tokensToAST — the same two steps MarkdownView
 * runs, just walked here instead of rendered. */
function parseTable(markdown) {
  const tokens = md.parse(markdown, {});
  const ast = tokensToAST(tokens);
  const table = ast.find((n) => n.type === 'table');
  assert.ok(table, 'fixture markdown did not parse to a table');
  return table;
}

describe('the real AST a table parses to', () => {
  const RAW = '| Drug | Dose | Notes |\n|---|---|---|\n' +
    '| Amoxicillin | 40 mg/kg/day divided twice daily for ten full days [4] | Take with food |\n';

  test('every th/td has exactly one child: its own `inline` node — never multiple siblings to stack', () => {
    const table = parseTable(RAW);
    const { header, body } = tableRows(table);
    [...header, ...body.flat()].forEach((cell) => {
      assert.equal(cell.children.length, 1, `${cell.type} should have one inline child, found ${cell.children.length}`);
      assert.equal(cell.children[0].type, 'inline');
    });
  });

  // ai.tsx's CITATION regex turns "[[article:12]]" into " [1]" *before* the
  // text ever reaches this parser, so a citation inside a cell is nothing
  // more than ordinary text that happens to end in "[1]" — it is already
  // the last word of the sentence, with nothing special to flow.
  test('a citation already substituted to "[n]" reads as ordinary cell text, at the end of the sentence it belongs to', () => {
    const table = parseTable(RAW);
    const { body } = tableRows(table);
    const runs = cellRuns(body[0][1]);
    assert.deepEqual(runs, [{ text: '40 mg/kg/day divided twice daily for ten full days [4]' }]);
  });

  test('cellPlainText reads the whole cell, for width estimation', () => {
    const table = parseTable(RAW);
    const { header, body } = tableRows(table);
    assert.deepEqual(header.map(cellPlainText), ['Drug', 'Dose', 'Notes']);
    assert.equal(cellPlainText(body[0][1]), '40 mg/kg/day divided twice daily for ten full days [4]');
  });

  test('bold/italic/code inside a cell carry their mark through cellRuns, same as prose', () => {
    const table = parseTable('| A | B |\n|---|---|\n| **strong** and `code` | *italic* |\n');
    const { body } = tableRows(table);
    assert.deepEqual(cellRuns(body[0][0]), [{ text: 'strong', bold: true }, { text: ' and ' }, { text: 'code', code: true }]);
    assert.deepEqual(cellRuns(body[0][1]), [{ text: 'italic', italic: true }]);
  });

  // lib/highlights.ts's keyPointsPlugin: the PedsHub-only node this module
  // carries instead of a citation chip.
  test('a plain key point ("==…==") inside a cell is a real `mark` node, kind "", a sibling of the cell\'s own text', () => {
    const table = parseTable('| Finding | Note |\n|---|---|\n| ==rapid shallow breathing index== rises | weaning fails |\n');
    const { body } = tableRows(table);
    const inline = body[0][0].children[0];
    assert.deepEqual(inline.children.map((c) => c.type), ['mark', 'text']);
    assert.equal(inline.children[0].sourceMeta.kind, '');
    assert.deepEqual(cellRuns(body[0][0]), [
      { text: 'rapid shallow breathing index', highlight: '' },
      { text: ' rises' },
    ]);
  });

  test('a named highlight ("=={red-flag} …==") inside a cell carries its kind through cellRuns', () => {
    const table = parseTable('| Finding | Note |\n|---|---|\n| =={red-flag} bilious vomiting== | call surgery |\n');
    const { body } = tableRows(table);
    assert.deepEqual(cellRuns(body[0][0]), [
      { text: '⚠ ', highlight: 'red-flag' },
      { text: 'bilious vomiting', highlight: 'red-flag' },
    ]);
  });

  test('a named highlight with bold inside has its icon once, and the icon counts toward the width', () => {
    const table = parseTable('| Finding |\n|---|\n| =={red-flag} **bilious** vomiting== |\n');
    const { body } = tableRows(table);
    const runs = cellRuns(body[0][0]);
    assert.equal(runs.filter((r) => r.text.includes('⚠')).length, 1);
    assert.deepEqual(runs, [
      { text: '⚠ ', highlight: 'red-flag' },
      { text: 'bilious', highlight: 'red-flag', bold: true },
      { text: ' vomiting', highlight: 'red-flag' },
    ]);
    assert.equal(cellPlainText(body[0][0]), '⚠ bilious vomiting');
  });

  test('a highlight and a citation together still read in order, each an ordinary run', () => {
    const table = parseTable('| Finding |\n|---|\n| ==key point== seen in 90% [2] |\n');
    const { body } = tableRows(table);
    assert.deepEqual(cellRuns(body[0][0]), [
      { text: 'key point', highlight: '' },
      { text: ' seen in 90% [2]' },
    ]);
  });

  test('an image in a cell reads as an image run, text empty, for Markdown.tsx\'s TableCell to render', () => {
    const table = parseTable('| Finding | Picture |\n|---|---|\n| normal | ![a chart](/uploads/figures/chart.svg) |\n');
    const { body } = tableRows(table);
    assert.deepEqual(cellRuns(body[0][1]), [{ text: '', image: { uri: '/uploads/figures/chart.svg', alt: 'a chart' } }]);
  });

  test('a widget placeholder in a cell still reads as a plain image run — Markdown.tsx\'s TableCell, not this module, tells it apart', () => {
    const table = parseTable('| Finding | Picture |\n|---|---|\n| normal | ![caption](/widgets/area-function) |\n');
    const { body } = tableRows(table);
    assert.deepEqual(cellRuns(body[0][1]), [{ text: '', image: { uri: '/widgets/area-function', alt: 'caption' } }]);
  });
});

describe("cellAlign — markdown-it's own :---:/---: column markup", () => {
  const RAW = '| Left | Center | Right | Default |\n|:---|:---:|---:|---|\n| a | b | c | d |\n';

  test('each column reports the alignment its delimiter row gave it', () => {
    const table = parseTable(RAW);
    const { header, body } = tableRows(table);
    assert.deepEqual(header.map(cellAlign), ['left', 'center', 'right', 'left']);
    // Every cell in a column carries the same alignment, header or body —
    // markdown-it's table rule sets the style attribute on both.
    assert.deepEqual(body[0].map(cellAlign), ['left', 'center', 'right', 'left']);
  });

  test('a cell with no attributes at all (a hand-built fixture, not a real parse) defaults to left', () => {
    assert.equal(cellAlign({ type: 'td' }), 'left');
    assert.equal(cellAlign(undefined), 'left');
  });
});

describe('estimateColumnWidths — natural width, a floor, a ceiling to wrap within, and a word that must never break', () => {
  test('a short column never goes under the minimum, even with no content at all', () => {
    assert.deepEqual(estimateColumnWidths([['', ''], ['X', '']]), [TABLE_COL_MIN, TABLE_COL_MIN]);
  });

  test('a long cell with ordinary (space-separated) words caps its column at the maximum, since it can wrap at a space', () => {
    const [w] = estimateColumnWidths([[Array(80).fill('word').join(' ')]]);
    assert.equal(w, TABLE_COL_MAX);
  });

  test('a single unbreakable word longer than the maximum grows the column instead of wrapping mid-word', () => {
    const longWord = 'x'.repeat(500); // one word, no spaces to wrap at
    const [w] = estimateColumnWidths([[longWord]]);
    assert.ok(w > TABLE_COL_MAX, `expected the column to grow past the ${TABLE_COL_MAX}px cap to fit one unbreakable word, got ${w}`);
  });

  test('a cell mixing a long unbreakable token with ordinary prose still grows to fit that one word, not just the cell\'s average length', () => {
    const prose = 'See the full chemical name here: ';
    const token = 'a'.repeat(60);
    const [w] = estimateColumnWidths([[prose + token]], { max: 150 });
    assert.ok(w >= Math.ceil(60 * 6.6), `the column must fit the 60-char unbreakable token even under a 150px cap, got ${w}`);
  });

  test("a column's width tracks its own longest cell, independently of other columns", () => {
    const widths = estimateColumnWidths([
      ['Drug', 'A very long evidence note that should push this column wide and is many words long'],
      ['Amoxicillin', 'ok'],
    ]);
    assert.ok(widths[0] < widths[1], 'the short "Drug" column should stay narrower than the long notes column');
    assert.ok(widths[0] >= TABLE_COL_MIN && widths[0] <= TABLE_COL_MAX);
    assert.ok(widths[1] >= TABLE_COL_MIN && widths[1] <= TABLE_COL_MAX);
  });

  test("a header wider than every body cell still holds its column open", () => {
    const widths = estimateColumnWidths([['A reasonably long header'], ['x']]);
    assert.ok(widths[0] > TABLE_COL_MIN);
  });

  test('rows of uneven length only widen the columns they actually have', () => {
    const widths = estimateColumnWidths([['A', 'B', 'C'], ['x']]);
    assert.equal(widths.length, 3);
    assert.equal(widths[1], TABLE_COL_MIN);
    assert.equal(widths[2], TABLE_COL_MIN);
  });

  test('a larger charPx (Markdown.tsx scales it to the article\'s own text size) widens the same text\'s column', () => {
    const text = 'Maintenance fluids by the Holliday-Segar method';
    const narrow = estimateColumnWidths([[text]], { charPx: 6.6, max: 400 })[0];
    const wide = estimateColumnWidths([[text]], { charPx: 9, max: 400 })[0];
    assert.ok(wide > narrow, `a bigger font's charPx should need a wider column: ${narrow} vs ${wide}`);
  });
});
