// The words a search was for, marked in an article (src/lib/searchHit.ts):
// counted in the article's text as the reader draws it, so the screen opens at
// the first word that is marked. Only text is counted, as only text is marked
// — not a code span, a picture's address or caption, or a link's address.
// The words themselves are the website's (tests/parity.test.cjs).
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const MarkdownIt = require('markdown-it');
const { keyPointsPlugin } = require('../src/lib/highlights.ts');
const { countHits, hitPattern, splitHits, termsOf } = require('../src/lib/searchHit.ts');

// The app's parser (components/Markdown.tsx).
const md = new MarkdownIt({ typographer: true }).use(keyPointsPlugin);
const count = (query, text) => countHits(md.parse(text, {}), hitPattern(query));

test('every whole word, in any case, in every kind of text', () => {
  assert.equal(count('dexamethasone', 'Give dexamethasone. Dexamethasone does not act for an hour; DEXAMETHASONE-resistant croup is rare.'), 3);
  assert.equal(count('dexamethasone', '## Dexamethasone\n\n- a dexamethasone dose\n\n> dexamethasone in a quote\n\n**dexamethasone** and *dexamethasone*'), 5);
  // A key point, a named one and a table's cells are text too.
  assert.equal(count('dexamethasone', '==Give dexamethasone== and =={first-line} dexamethasone=='), 2);
  assert.equal(count('dexamethasone', '| Drug | Dose |\n| --- | --- |\n| Dexamethasone | 0.15 mg/kg |\n| Prednisolone | if no dexamethasone |'), 2);
  // A link's words are marked; its address is not.
  assert.equal(count('croup', '[croup in winter](pedshub-article:croup) and [more](https://example.com/croup)'), 1);
});

test('not code, not a picture, not part of a longer word', () => {
  assert.equal(count('dexamethasone', 'The order: `dexamethasone` in the system.'), 0);
  assert.equal(count('steeple', '![The steeple sign](/uploads/media/steeple.svg)'), 0);
  assert.equal(count('rash', 'He began to thrash about; a rashly drawn conclusion.'), 0);
  assert.equal(count('of', 'The proof of it.'), 0);
});

test('a query with nothing worth marking marks nothing', () => {
  assert.equal(hitPattern(''), null);
  assert.equal(hitPattern('of to a'), null);
  assert.equal(hitPattern(undefined), null);
  assert.equal(count('of', 'Anything at all.'), 0);
  assert.deepEqual(splitHits('Anything at all.', null), [{ text: 'Anything at all.', hit: false }]);
});

test('marked pieces join back into the text as written', () => {
  const text = 'Fever then a rash, then fever again — Fever-free by day 3.';
  const pieces = splitHits(text, hitPattern('fever rash'));
  assert.equal(pieces.map((p) => p.text).join(''), text);
  assert.deepEqual(pieces.filter((p) => p.hit).map((p) => p.text), ['Fever', 'rash', 'fever', 'Fever']);
  // The longest word first, so the whole word is marked and not its stem.
  assert.deepEqual(termsOf('seizure seizures'), ['seizures', 'seizure']);
  assert.deepEqual(splitHits('Two seizures.', hitPattern('seizure seizures')).filter((p) => p.hit).map((p) => p.text), ['seizures']);
});
