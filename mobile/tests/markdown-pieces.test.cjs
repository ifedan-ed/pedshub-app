// A long article is drawn a piece at a time (src/lib/markdownPieces.ts). The
// pieces are whole blocks, so together they are the article, and they read
// exactly as the whole does: the same Markdown parser (the app's, with its
// key points) gives the same HTML for the pieces as for the article.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const MarkdownIt = require('markdown-it');
const { keyPointsPlugin } = require('../src/lib/highlights.ts');
const { markdownPieces } = require('../src/lib/markdownPieces.ts');

const md = new MarkdownIt({ typographer: true }).use(keyPointsPlugin);

// Every kind of block an article has, and some that only look like a break.
const ARTICLE = [
  '## Physiology',
  '',
  'Ventilation clears CO2; oxygenation depends on ==mean airway pressure== and "FiO2".',
  'A second line of the same paragraph',
  'and a lazy third.',
  '',
  'Setext heading',
  '--------------',
  '',
  '- tight item one',
  '- tight item two',
  '  - nested under two',
  '',
  '3. an ordered list that starts at three',
  '',
  '4. loose, with a blank line between items',
  '',
  '   and a second paragraph inside the item',
  '',
  '| Setting | Infant | Child |',
  '| --- | --- | --- |',
  '| Tidal volume | 6-8 mL/kg | 6-8 mL/kg |',
  '| PEEP | 5 | 5 |',
  '',
  '```',
  'a fenced block',
  '',
  '## not a heading inside the fence',
  '',
  '- nor a list',
  '```',
  '',
  '> A quotation, first paragraph.',
  '>',
  '> Its second paragraph.',
  '',
  '***',
  '',
  '![Pressure-volume loop](/uploads/figures/pv-loop.svg)',
  '',
  '<div class="note">An HTML block</div>',
  '',
  '### Weaning',
  '',
  ...Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1}: the spontaneous breathing trial, ==rapid shallow breathing index== and extubation readiness, worded at length so the text runs on.\n`),
].join('\n');

test('the pieces are the article, and render as it does', () => {
  for (const size of [1, 80, 400, 1500, 100000]) {
    const pieces = markdownPieces(ARTICLE, md, size);
    assert.equal(pieces.join('\n'), ARTICLE, `size ${size}`);
    assert.equal(pieces.map((p) => md.render(p)).join(''), md.render(ARTICLE), `size ${size}`);
  }
});

test('a long text is cut into pieces of about the size asked', () => {
  const pieces = markdownPieces(ARTICLE, md, 400);
  assert.ok(pieces.length >= 6, `${pieces.length} pieces`);
  for (const p of pieces.slice(0, -1)) assert.ok(p.length >= 400 && p.length < 400 + 300, `a piece of ${p.length}`);
  // A short text stays one piece.
  assert.equal(markdownPieces(ARTICLE, md, 100000).length, 1);
});

test('a fence, a table and a list are never cut through', () => {
  const pieces = markdownPieces(ARTICLE, md, 1);
  assert.ok(pieces.some((p) => p.startsWith('```') && p.trimEnd().endsWith('```') && p.includes('## not a heading')));
  assert.ok(pieces.some((p) => p.startsWith('| Setting') && p.includes('| PEEP | 5 | 5 |')));
  assert.ok(pieces.some((p) => p.startsWith('3. an ordered list') && p.includes('and a second paragraph inside the item')));
});

test('Windows line ends and empty text', () => {
  assert.deepEqual(markdownPieces('one\r\n\r\ntwo', md, 1), ['one\n', 'two']);
  assert.deepEqual(markdownPieces('', md), ['']);
  assert.deepEqual(markdownPieces(null, md), ['']);
});
