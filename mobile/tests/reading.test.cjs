// Selectable reading text and its Copy (src/lib/reading.ts,
// src/components/ReadingText.tsx, src/components/CopyText.tsx).
//
// - readingRole: a selectable block is a UITextView on the iPhone only, its
//   runs part of it; Android and the browser keep React Native's Text.
// - plainText / explanationWords: the words Copy takes, pictures, figures
//   and widgets left out, a table's words kept as rows.
// - The runs inside a selectable block are ReadingText everywhere they are
//   drawn (Markdown's rules, Listen's runs, the citation mark): a plain
//   react-native Text there would be a box in the line on the iPhone, which
//   can't be selected or tapped. Read from the source, since these files
//   import react-native.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { readingRole, plainText, offersCopy, explanationWords, blockTextStyle, COPY_FROM_CHARS } = require('../src/lib/reading.ts');

const src = (p) => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');

test('a selectable block is a text view on the iPhone only', () => {
  assert.equal(readingRole('ios', false, true), 'block');
  assert.equal(readingRole('ios', true, undefined), 'run');
  assert.equal(readingRole('ios', true, true), 'run', 'a run inside a block never starts a block of its own');
  assert.equal(readingRole('ios', false, undefined), 'plain', 'a label stays React Native Text');
  assert.equal(readingRole('ios', false, false), 'plain');
  for (const os of ['android', 'web']) {
    assert.equal(readingRole(os, false, true), 'plain');
    assert.equal(readingRole(os, true, undefined), 'plain');
  }
  assert.equal(readingRole('ios', false, true, true), 'plain', 'with a screen reader on, React Native Text: the text view has no accessibility');
});

test("a block's text style is where it sits: the body's, a heading's, a list's content", () => {
  const styles = {
    body: { color: 'ink', fontSize: 16, lineHeight: 24, marginBottom: 4 },
    heading2: { fontSize: 21, fontWeight: '800', marginTop: 18 },
    paragraph: { marginBottom: 12 },
    list_item: [{ flexDirection: 'row' }, { color: 'item' }],
    bullet_list_content: { fontStyle: 'italic' },
  };
  assert.deepEqual(blockTextStyle([{ type: 'paragraph' }, { type: 'body' }], styles), { color: 'ink', fontSize: 16, lineHeight: 24 });
  assert.deepEqual(blockTextStyle([{ type: 'heading2' }, { type: 'body' }], styles), { color: 'ink', fontSize: 21, lineHeight: 24, fontWeight: '800' });
  assert.deepEqual(blockTextStyle([{ type: 'list_item' }, { type: 'bullet_list' }, { type: 'body' }], styles),
    { color: 'item', fontSize: 16, lineHeight: 24, fontStyle: 'italic' });
  assert.deepEqual(blockTextStyle(undefined, styles), {});
});

test('Copy takes the words: marks, links and key points as their words, pictures and widgets left out', () => {
  const text = [
    '## Physiology',
    '',
    'A **bold** claim, ==a key point== and [[kawasaki-disease]], with [a link](https://example.org).',
    'The same paragraph.',
    '',
    '![Figure 1: the ductus](/uploads/figure.svg)',
    '',
    '![Starling curve](/widgets/starling-curve)',
    '',
    'End.',
  ].join('\n');
  assert.equal(plainText(text), [
    'Physiology',
    '',
    'A bold claim, a key point and Kawasaki disease, with a link.',
    'The same paragraph.',
    '',
    'End.',
  ].join('\n'));
});

test('Copy keeps lists as lines, each list its own block, an ordered one from its start', () => {
  const text = '- one\n- two\n  1. nested\n\nBetween.\n\n3. three\n4. four';
  assert.equal(plainText(text), '- one\n- two\n  1. nested\n\nBetween.\n\n3. three\n4. four');
});

test("Copy keeps a loose list's later paragraph under its item, and the next item on its own line", () => {
  assert.equal(plainText('- a\n\n  second para of a\n- b'), '- a\n\n  second para of a\n\n- b');
  assert.equal(plainText('- a\n- b\n\n  more of b\n- c\n- d'), '- a\n- b\n\n  more of b\n\n- c\n- d', 'the items after it are one block again');
  assert.equal(plainText('- a\n\n- b'), '- a\n- b', 'a loose list of one-paragraph items stays one block');
});

test("Copy keeps a table's words, a row a line, cells apart by tabs", () => {
  assert.equal(plainText('| Drug | Dose |\n|---|---|\n| **Aspirin** | 80 mg/kg |'), 'Drug\tDose\nAspirin\t80 mg/kg');
});

test('an empty text copies nothing', () => {
  assert.equal(plainText(''), '');
  assert.equal(plainText(null), '');
});

test('an explanation copies with its key points under it', () => {
  assert.equal(explanationWords('Because *this*.', [{ text: 'One' }, { text: ' ' }, { text: 'Two' }]), 'Because this.\n\nKey points\n- One\n- Two');
  assert.equal(explanationWords('Because.', null), 'Because.');
});

test('only a long text gets its own Copy button', () => {
  assert.equal(offersCopy('short'), false);
  assert.equal(offersCopy(null), false);
  assert.equal(offersCopy('x'.repeat(COPY_FROM_CHARS)), true);
  assert.equal(offersCopy(` ${'x'.repeat(COPY_FROM_CHARS - 1)} `), false, 'spaces at the ends do not count');
});

test('every run inside a selectable block is a ReadingText', () => {
  const md = src('components/Markdown.tsx');
  assert.match(md, /textgroup: \(node: any, children: any, parent: any, styles: any\) => \(\s*<ReadingText key=\{node\.key\} selectable=\{selectable\} style=\{\[blockTextStyle\(parent, styles\)/, 'a block of words is a selectable ReadingText');
  assert.match(md, /textcomponent=\{ReadingText\}/, "the library's own runs (bold, italic, code) are ReadingText");
  assert.doesNotMatch(md, /<Pressable/, 'a link is a run of its line, never a pressable box in it');
  const spoken = src('components/listen/SpokenText.tsx');
  assert.doesNotMatch(spoken, /import \{[^}]*\bText\b[^}]*\} from "react-native"/, "Listen's runs never use react-native's Text");
  assert.match(src('components/AiCite.tsx'), /if \(inBlock\) \{\s*return \(\s*<ReadingText onPress/, 'the citation mark is a run inside a text view');
});
