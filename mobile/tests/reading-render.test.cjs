// Reading text as it reaches the phone's native views (tests/rn-render.cjs:
// the real Markdown, ReadingText and text view JavaScript, React Native
// stood in for).
//
// - Every run of a selectable block has a font size and an ink. A run with
//   none reaches the iPhone's text view at size 0: a named highlight's icon
//   and a line break inside a paragraph did, before the block carried the
//   text style of where it sits.
// - Nothing but runs inside a text view: a box in the line there can't be
//   selected or tapped.
// - With VoiceOver on there is no text view: links are Text links, a
//   citation is its chip read as "Source n", a named highlight says its name.
// - The citation run is tappable across the chip's width, not only its digit.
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

test('iPhone: every run of a selectable block reaches the text view with a font size and an ink', () => {
  for (const [label, props] of [
    ['an article', {}],
    ['a summary (lede)', { lede: true }],
    ['a small text', { size: 13 }],
    ['an AI answer', { cite }],
    ["a search's words marked", { highlight: 'croup' }],
    ['read along by Listen', { section: 's1', row: 'r1' }],
  ]) {
    const { runs, misplaced } = drawMarkdown(SAMPLE, props);
    assertEveryRunSized(runs, label);
    assert.deepEqual(misplaced, [], `${label}: nothing but runs inside a text view`);
  }
});

test("iPhone: a named highlight's icon and a soft line break are drawn at the block's size", () => {
  const { runs } = drawMarkdown('Before\nafter, =={red-flag} bilious vomiting==.\n\n## =={avoid} Salbutamol==\n\n- one\n  two');
  const at = (text) => runs.filter((r) => r.text === text).map((r) => r.style.fontSize);
  assert.deepEqual(at('⚠ '), [16]);
  assert.deepEqual(at('⊘ '), [21], "a heading's icon takes the heading's size");
  assert.deepEqual(at('\n'), [16, 16], "a paragraph's and a list item's line breaks");
});

test('Android and the browser: every string in a block has a font size (React Native Text inherits it)', () => {
  const { runs, texts } = drawMarkdown(SAMPLE, { os: 'android', cite });
  assert.equal(runs.length, 0, 'no text view off the iPhone');
  const inBlocks = texts.filter((t) => t.block);
  assert.ok(inBlocks.length > 20);
  for (const t of inBlocks) assert.ok(t.style.fontSize > 0, `${JSON.stringify(t.text)} has no font size`);
  assert.equal(texts.find((t) => t.text === '⚠ ').style.fontSize, 16, 'the icon is the size of its words, not the default 14');
});

test('VoiceOver on: no text view; links are Text links, a citation is its chip, a highlight says its name', () => {
  const opened = [];
  const { runs, texts, boxes } = drawMarkdown(SAMPLE, { screenReader: true, cite: (n) => opened.push(n) });
  assert.equal(runs.length, 0, 'React Native Text, whose links VoiceOver finds');
  const link = texts.find((t) => t.text === 'a link');
  assert.equal(link.role, 'link');
  assert.equal(typeof link.onPress, 'function');
  assert.ok(texts.some((t) => t.text === 'Croup' && t.role === 'link' && t.onPress), 'a cross-reference is a link');
  const chip = boxes.find((b) => b.name === 'Pressable' && b.props.testID === 'ai-cite-1');
  assert.ok(chip, 'the citation is its tappable chip');
  assert.equal(chip.props.accessibilityRole, 'link');
  assert.equal(chip.props.accessibilityLabel, 'Source 1');
  chip.props.onPress();
  assert.deepEqual(opened, [1]);
  assert.ok(texts.some((t) => t.text === 'Red flag: '), "a named highlight's name is read, not its icon");
  assert.ok(!texts.some((t) => t.text === '⚠ '));

  // Off again: the text view is back.
  assert.ok(drawMarkdown(SAMPLE, { cite }).runs.length > 20);
});

test('iPhone: a citation is tappable across the width of its chip, the tint on its number only', () => {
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
  assert.equal(mark[0].style.backgroundColor, 'transparent');
  assert.notEqual(mark[1].style.backgroundColor, 'transparent');
  mark[0].onPress();
  mark[1].onPress();
  assert.deepEqual(opened, [2, 2]);
  assert.ok(!/\s/.test(mark.map((r) => r.text).join('').replace(/[  ]/g, '')), 'no breaking space inside the mark');
});
