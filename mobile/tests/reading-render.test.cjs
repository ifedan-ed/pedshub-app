// Reading text as it reaches the phone's native views (tests/rn-render.cjs:
// the real Markdown, ReadingText and rich text module JavaScript, React
// Native and the native text view stood in for).
//
// - Every run of a selectable block has a font size and an ink, on both
//   phones: a named highlight's icon and a line break inside a paragraph
//   once reached the text view at size 0, before the block carried the
//   text style of where it sits.
// - Nothing but runs inside a block: a box in the line throws (the block
//   reads its children as runs).
// - The citation run is tappable across the chip's width, not only its
//   digit; a link and a citation open through the text view's own link.
// - Listen's read-along: the lit sentence and word are runs of the
//   paragraph, and a tap on a sentence reads from it.
// - The browser build keeps React Native's Text.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { drawMarkdown, CITE_SCHEME } = require('./rn-render.cjs');
const { HIGHLIGHTS } = require('../src/lib/highlights.ts');

// Every kind of run a block can hold: headings, emphasis, code, both kinds
// of line break, links and cross-references, key points and every named
// highlight, lists (loose, nested, ordered), a quote, a table's neighbour.
const SAMPLE = [
  '# Croup',
  '## Treatment',
  '### At home',
  '',
  'A **bold**, *italic*, ~~struck~~ and `coded` claim with a soft',
  'break and a hard  ',
  'break, ==a key point==, [[101|Croup]] and [a link](https://example.org).',
  '',
  ...HIGHLIGHTS.map((h) => `- =={${h.key}} ${h.label} words== after it`),
  '',
  '1. first',
  '',
  '   its second paragraph',
  '2. second',
  '   - nested **bold**',
  '',
  '> A quoted *line*',
  '',
  '| A | B |',
  '|---|---|',
  '| 1 | 2 |',
  '',
  `Dexamethasone [1](${CITE_SCHEME}1) works.`,
].join('\n');

const cite = () => {};

function assertEveryRunSized(runs, label) {
  assert.ok(runs.length > 20, `${label}: the sample reached the text view`);
  for (const run of runs) {
    assert.ok(typeof run.style.fontSize === 'number' && run.style.fontSize > 0, `${label}: ${JSON.stringify(run.text)} has no font size`);
    assert.ok(run.style.color, `${label}: ${JSON.stringify(run.text)} has no ink`);
  }
}

test('the phones: every run of a selectable block reaches the text view with a font size and an ink', () => {
  for (const os of ['ios', 'android']) {
  for (const [label, props] of [
    ['an article', {}],
    ['a summary (lede)', { lede: true }],
    ['a small text', { size: 13 }],
    ['an AI answer', { cite }],
    ["a search's words marked", { highlight: 'croup' }],
    ['read along by Listen', { section: 's1', row: 'r1' }],
  ]) {
    const { runs, paragraphs } = drawMarkdown(SAMPLE, { os, ...props });
    assertEveryRunSized(runs, `${os}, ${label}`);
    assert.ok(paragraphs.every((p) => p.selectable === true), `${os}, ${label}: every block selectable`);
    // The library lays a paragraph out as a row, where the text view has no
    // width of its own: a block takes the row's whole width.
    assert.ok(paragraphs.every((p) => p.style.width === '100%'), `${os}, ${label}: every block the width of its row`);
  }
  }
});

test("a heading's block is a heading to VoiceOver and TalkBack (the text view's trait); no other block is", () => {
  for (const os of ['ios', 'android']) {
    const { paragraphs } = drawMarkdown('# Croup\n\nA **barking** cough.\n\n### At home\n\n- humid air', { os });
    const words = (p) => p.paragraph.runs.map((r) => r.text).join('');
    assert.deepEqual(paragraphs.map((p) => [words(p), p.header]),
      [['Croup', true], ['A barking cough.', false], ['At home', true], ['humid air', false]], os);
  }
});

test("a card's words are not selectable: React Native's Text, no text view", () => {
  const { paragraphs, texts } = drawMarkdown('A **card** front.', { selectable: false });
  assert.equal(paragraphs.length, 0);
  assert.ok(texts.some((t) => t.text === 'card'));
});

test('a box in a selectable block is refused, never drawn over the text', () => {
  const React = require('react');
  const { ReadingText } = require('../src/components/ReadingText.tsx');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { View } = require('react-native');
  assert.throws(() => renderToStaticMarkup(React.createElement(ReadingText, { selectable: true }, 'a ', React.createElement(View))), /only words/);
});

test("a named highlight's icon and a soft line break are drawn at the block's size", () => {
  const { runs } = drawMarkdown('Before\nafter, =={red-flag} bilious vomiting==.\n\n## =={avoid} Salbutamol==\n\n- one\n  two');
  const at = (text) => runs.filter((r) => r.text === text).map((r) => r.style.fontSize);
  assert.deepEqual(at('⚠ '), [16]);
  assert.deepEqual(at('⊘ '), [21], "a heading's icon takes the heading's size");
  assert.deepEqual(at('\n'), [16, 16], "a paragraph's and a list item's line breaks");
});

test('the browser build: every string in a block has a font size (React Native Text inherits it)', () => {
  const { runs, texts } = drawMarkdown(SAMPLE, { os: 'web', cite });
  assert.equal(runs.length, 0, 'no native text view in the browser');
  const inBlocks = texts.filter((t) => t.block);
  assert.ok(inBlocks.length > 20);
  for (const t of inBlocks) assert.ok(t.style.fontSize > 0, `${JSON.stringify(t.text)} has no font size`);
  assert.equal(texts.find((t) => t.text === '⚠ ').style.fontSize, 16, 'the icon is the size of its words, not the default 14');
});

test('a citation is tappable across the width of its chip, the tint on its number only', () => {
  const opened = [];
  const { runs } = drawMarkdown(`Dexamethasone [2](${CITE_SCHEME}2) works.`, { cite: (n) => opened.push(n) });
  const i = runs.findIndex((r) => r.text === ' ' + '2 ');
  assert.ok(i > 0, 'the number between figure spaces, as the chip pads it');
  const mark = runs.slice(i - 1, i + 2);
  assert.deepEqual(mark.map((r) => r.text), [' ', ' 2 ', ' '], 'no-break spaces either side, untinted');
  for (const r of mark) {
    assert.equal(typeof r.onPress, 'function', `${JSON.stringify(r.text)} is part of the tap target`);
    assert.ok(r.style.fontSize > 0);
  }
  assert.equal(mark[0].style.backgroundColor, 0, 'no background either side');
  assert.notEqual(mark[1].style.backgroundColor, 0);
  mark[0].onPress();
  mark[1].onPress();
  assert.deepEqual(opened, [2, 2]);
  assert.ok(!/\s/.test(mark.map((r) => r.text).join('').replace(/[  ]/g, '')), 'no breaking space inside the mark');
});

test('a link opens through the text view, with its address', () => {
  const opened = [];
  const linking = require('react-native').Linking;
  const was = linking.openURL;
  linking.openURL = async (u) => { opened.push(u); };
  try {
    const { runs } = drawMarkdown('See [the guide](https://example.org/g) now.');
    const link = runs.find((r) => r.text === 'the guide');
    assert.equal(link.style.fontWeight, 600, "a link's own weight");
    link.onPress();
    assert.deepEqual(opened, ['https://example.org/g']);
  } finally { linking.openURL = was; }
});
