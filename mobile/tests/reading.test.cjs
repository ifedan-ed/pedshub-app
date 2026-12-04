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

const { readingRole, plainText, offersCopy, explanationWords, COPY_FROM_CHARS } = require('../src/lib/reading.ts');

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
  assert.match(md, /textgroup: \(node: any, children: any, _parent: any, styles: any\) => \(\s*<ReadingText key=\{node\.key\} selectable=\{selectable\}/, 'a block of words is a selectable ReadingText');
  assert.match(md, /textcomponent=\{ReadingText\}/, "the library's own runs (bold, italic, code) are ReadingText");
  assert.doesNotMatch(md, /<Pressable/, 'a link is a run of its line, never a pressable box in it');
  const spoken = src('components/listen/SpokenText.tsx');
  assert.doesNotMatch(spoken, /import \{[^}]*\bText\b[^}]*\} from "react-native"/, "Listen's runs never use react-native's Text");
  assert.match(src('components/AiCite.tsx'), /if \(inBlock\) \{\s*return \(\s*<ReadingText onPress/, 'the citation mark is a run inside a text view');
});
