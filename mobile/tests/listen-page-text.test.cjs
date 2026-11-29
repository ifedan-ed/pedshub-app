// Listen's read-along finds the words being said in the text the article
// screen draws (src/lib/listen/pageText): the Markdown parsed once into the
// AST the screen renders, its text read in drawing order and cut into the
// website's tokens. These are the website's own page cases
// (frontend/src/components/listen/readAlong.test.js, readAlongTable.test.js,
// figurePath.test.jsx) as the app draws the same text, and what the server
// numbers (backend tests/test_listen_read_along.py). Plain Node: `npm test`.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { astFor, figureFor, sectionText } = require('../src/lib/listen/pageText.ts');
const { locate, sentenceStarts, wordForToken } = require('../src/lib/listen/readAlong.ts');
const { cellHit, locateCells } = require('../src/lib/listen/readAlongTable.ts');
const { tokenize } = require('../src/lib/listen/readAlong.ts');

const shown = (text, span) => span && text.tokens.slice(span[0], span[1] + 1).map((t) => t.t).join(' ');

describe('a section\'s words, in the order the screen draws them', () => {
  // The website's case: a heading, a paragraph with bold, a link, a symbol
  // and a citation, a picture, another paragraph, and maths (here, code).
  const text = sectionText([
    { kind: 'plain', row: 't1', key: 't1', text: 'Work-up' },
    { kind: 'markdown', row: 's1-0', text: 'Give **0.15 mg/kg** when [SpO2](https://example.com/spo2) ≥ 92%.\nThe PaCO2 rose[1].\n\n![Lung volume](/uploads/media/lung.svg)\n\nGive it again.' },
  ]);
  const piece = {
    chars: 200,
    words: [
      [0, 8, 0, 'Work-up'], [10, 14, 1, 'Give'], [15, 43, 1, '0.15 mg/kg'], [44, 48, 1, 'when'],
      [49, 56, 1, 'SpO2'], [57, 81, 1, ' ≥ '], [82, 93, 1, '92%.'], [94, 97, 2, 'The'],
      [98, 107, 2, 'PaCO2'], [108, 113, 2, 'rose.'], [115, 135, 3, null], [137, 141, 4, 'Give'],
      [142, 144, 4, 'it'], [145, 151, 4, 'again.'], [152, 160, 4, 'Nowhere'],
    ],
    sentences: [[0, 8, 'title', null], [10, 93, 'text', null], [94, 113, 'text', null],
      [115, 135, 'figure', { src: '/uploads/media/lung.svg', n: 0 }], [137, 160, 'text', null]],
  };
  const [located] = locate(text, [piece]);

  test('every word found where the website finds it, the picture\'s caption never', () => {
    assert.ok(!text.tokens.some((t) => t.t === 'lung'), 'a picture\'s caption is not text to find');
    assert.deepEqual(located.map((span) => shown(text, span)), [
      'work up', 'give', '0 15 mg kg', 'when', 'spo2', '≥', '92', 'the', 'paco2', 'rose', null,
      'give', 'it', 'again', null]);
    // The second "Give" is the one further down, not the first again.
    assert.ok(located[11][0] > located[1][0]);
  });

  test('a tap: the word under it, and the sentence\'s first word', () => {
    // "it" of "Give it again.".
    const token = text.tokens.findIndex((t, i) => t.t === 'it' && i > located[10 - 1][1]);
    assert.deepEqual(wordForToken([located], token), { piece: 0, word: 12 });
    assert.equal(sentenceStarts(piece)[4], 11);
  });

  test('the figure is found by its address, and nothing is outlined on a guess', () => {
    assert.equal(figureFor(text, 'figure', piece.sentences[3][3])?.key, text.figures[0].key);
    assert.equal(figureFor(text, 'figure', { src: '/uploads/media/other.svg', n: 0 }), null);
    assert.equal(figureFor(text, 'widget', { n: 0 }), null);
  });

  test('each run knows its block and where in the block it starts', () => {
    const give = text.nodes.find((n) => n.text === 'Give ');
    assert.equal(give.block, 0);
    assert.equal(give.start, 0);
    const bold = text.nodes.find((n) => n.text === '0.15 mg/kg');
    assert.equal(bold.start, 5);
    const again = text.nodes.find((n) => n.text === 'Give it again.');
    assert.equal(again.block, 2);
    const blocks = text.blocks.filter((b) => b.row === 's1-0');
    assert.deepEqual(blocks.map((b) => b.block), [0, 1, 2]);
  });
});

describe('what is and is not text', () => {
  const words = (md) => sectionText([{ kind: 'markdown', row: 'r', text: md }]).tokens.map((t) => t.t);

  test('links, key points, coloured highlights, inline code, lists and quotes are text', () => {
    assert.deepEqual(words('[croup in winter](pedshub-article:croup) and ==a key point== and =={red-flag} bilious vomiting=='),
      ['croup', 'in', 'winter', 'and', 'a', 'key', 'point', 'and', 'bilious', 'vomiting']);
    assert.deepEqual(words('The order: `dexamethasone` here.'), ['the', 'order', 'dexamethasone', 'here']);
    assert.deepEqual(words('- one\n- two\n\n> three'), ['one', 'two', 'three']);
    assert.deepEqual(words('## A heading\n\nBody.'), ['a', 'heading', 'body']);
  });

  test('pictures, widgets, tables and code blocks are not', () => {
    assert.deepEqual(words('Before.\n\n![A caption](/uploads/x.svg)\n\n![Area](/widgets/area-function)\n\n| A | B |\n| --- | --- |\n| c | d |\n\n```\ncode\n```\n\nAfter.'),
      ['before', 'after']);
  });

  test('a cross-reference reads as its label, as the screen shows it', () => {
    assert.deepEqual(words('See [[102|Bronchiolitis]].'), ['see', 'bronchiolitis']);
  });
});

describe('the introduction: the title, the summary and the introduction', () => {
  test('in that order, as `intro` is read', () => {
    const text = sectionText([
      { kind: 'plain', row: 'a1-h1', key: 'a1-h1', text: 'Croup' },
      { kind: 'markdown', row: 'a1-lede', text: 'A viral illness.' },
      { kind: 'markdown', row: 'a1-c-0', text: 'Croup is common.' },
    ]);
    assert.deepEqual(text.tokens.map((t) => t.t), ['croup', 'a', 'viral', 'illness', 'croup', 'is', 'common']);
    assert.deepEqual(text.nodes.map((n) => n.key), ['a1-h1', 'a1-lede:2', 'a1-c-0:2']);
  });

  // The summary is drawn as Markdown, its cross-references live links (as
  // the website's article head): the read-along reads the link's words, never
  // the brackets or the article's number, and finds the sentence across it.
  test('a cross-reference in the summary is read as its words, inside a live link', () => {
    const summary = 'Discharge with itching; see [[404|vulvovaginitis]] for the differential.';
    const text = sectionText([
      { kind: 'plain', row: 'a402-h1', key: 'a402-h1', text: 'Trichomoniasis' },
      { kind: 'markdown', row: 'a402-lede', text: summary },
    ]);
    const words = text.tokens.map((t) => t.t);
    assert.deepEqual(words.slice(1), ['discharge', 'with', 'itching', 'see', 'vulvovaginitis', 'for', 'the', 'differential']);
    assert.ok(!text.nodes.some((n) => /\[\[|\]\]|404/.test(n.text)), 'no brackets or number in what is drawn');
    // The node the link's words are in sits under a link to article 404.
    const ast = astFor('a402-lede', summary);
    const links = [];
    const walk = (node) => { if (node.type === 'link') links.push(node); (node.children || []).forEach(walk); };
    ast.forEach(walk);
    assert.equal(links.length, 1);
    assert.equal(links[0].attributes.href, 'pedshub-article:404');
    // The server's map of the spoken words (it reads the label too) finds each in the drawn text.
    const [located] = locate(text, [{ chars: 60, words: [[0, 3, 0, 'see'], [4, 18, 0, 'vulvovaginitis'], [19, 22, 0, 'for']] }]);
    assert.deepEqual(located.map((span) => shown(text, span)), ['see', 'vulvovaginitis', 'for']);
  });
});

describe('tables: numbered as the server numbers them, cells as table.rows counts them', () => {
  const md = 'Lesions compared.\n\n| Lesion | Pulmonary blood flow | ECG |\n| --- | --- | --- |\n'
    + '| Tetralogy of Fallot | Decreased | RAD, **RVH**, RVH strain |\n| TAPVR, obstructed | — | [RVH](https://example.com/rvh) |';
  // The section drawn in two rows, with a second table in the second.
  const text = sectionText([
    { kind: 'markdown', row: 'r0', text: md },
    { kind: 'markdown', row: 'r1', text: 'More.\n\n| X | Y |\n| --- | --- |\n| 1 | 2 |' },
  ]);

  test('the n-th table across the section\'s rows; row 0 the header', () => {
    assert.equal(text.tables.length, 2);
    assert.equal(text.tables[0].row, 'r0');
    assert.equal(text.tables[1].row, 'r1');
    assert.deepEqual(text.tables[0].cells, [['Lesion', 'Pulmonary blood flow', 'ECG'],
      ['Tetralogy of Fallot', 'Decreased', 'RAD, RVH, RVH strain'], ['TAPVR, obstructed', '—', 'RVH']]);
    assert.deepEqual(text.tables[1].cells, [['X', 'Y'], ['1', '2']]);
  });

  test('the website\'s table piece finds the same words in the same cells', () => {
    const piece = {
      chars: 145,
      words: [[0, 7, 0, 'Lesions'], [8, 17, 0, 'compared.'], [19, 33, 1, null],
        [35, 44, 2, 'Tetralogy', [1, 0]], [45, 47, 2, 'of', [1, 0]], [48, 55, 2, 'Fallot', [1, 0]],
        [56, 65, 3, 'Pulmonary', [0, 1]], [66, 71, 3, 'blood', [0, 1]], [72, 77, 3, 'flow', [0, 1]],
        [78, 88, 3, 'Decreased', [1, 1]], [89, 93, 4, 'ECG', [0, 2]], [94, 98, 4, 'RAD,', [1, 2]],
        [99, 103, 4, 'RVH,', [1, 2]], [104, 107, 4, 'RVH', [1, 2]], [108, 115, 4, 'strain', [1, 2]],
        [117, 123, 5, 'TAPVR,', [2, 0]], [124, 135, 5, 'obstructed', [2, 0]], [136, 140, 6, 'ECG', [0, 2]],
        [141, 145, 6, 'RVH', [2, 2]]],
      sentences: [[0, 17, 'text', null], [19, 33, 'table', { n: 0 }], [35, 55, 'table', { n: 0, row: 1 }],
        [56, 88, 'table', { n: 0, row: 1 }], [89, 115, 'table', { n: 0, row: 1 }],
        [117, 135, 'table', { n: 0, row: 2 }], [136, 145, 'table', { n: 0, row: 2 }]],
    };
    const tokensOf = (at) => tokenize(text.tables[0].cells[at[0]]?.[at[1]] || '');
    const found = locateCells(piece, tokensOf);
    assert.equal(found[0], null);
    assert.deepEqual(found[6], { at: [0, 1], first: 0, last: 0 });
    assert.deepEqual(found[9], { at: [1, 1], first: 0, last: 0 });
    // The second "RVH" is the second one.
    assert.deepEqual(found[12], { at: [1, 2], first: 1, last: 1 });
    assert.deepEqual(found[13], { at: [1, 2], first: 2, last: 2 });
    assert.deepEqual(found[17], { at: [0, 2], first: 0, last: 0 });
    // A tap on "Decreased" reads "Pulmonary blood flow: decreased"; on the empty cell, its row.
    assert.deepEqual(cellHit([piece], 0, 1, 1), { piece: 0, word: 6 });
    assert.deepEqual(cellHit([piece], 0, 2, 1), { piece: 0, word: 15 });
  });
});

describe('figures: the address the server names is the address the screen draws', () => {
  test('the four cases the server and the website pin (spaces, %XX, <…>, a title)', () => {
    const md = '![plain](media/plain.svg)\n\n![spaced](</uploads/media/my file.png>)\n\n'
      + '![encoded](/uploads/media/pct%20file.png)\n\n![titled](/uploads/Media/Case.PNG "A title")';
    const text = sectionText([{ kind: 'markdown', row: 'r', text: md }]);
    const fromTheMap = ['media/plain.svg', '/uploads/media/my%20file.png', '/uploads/media/pct%20file.png', '/uploads/Media/Case.PNG'];
    assert.deepEqual(text.figures.map((f) => f.src), fromTheMap);
    fromTheMap.forEach((src, n) => assert.equal(figureFor(text, 'figure', { src, n: 0 }).key, text.figures[n].key));
  });

  test('widgets are numbered in order, a caption-only one too', () => {
    const md = '![Area under a curve](/widgets/area-function)\n\nText.\n\n![Not built yet](/widgets/no-such-widget)\n\n![A picture](/uploads/a.svg)\n\n![Euler](/widgets/euler-method)';
    const text = sectionText([{ kind: 'markdown', row: 'r', text: md }]);
    assert.equal(text.widgets.length, 3);
    assert.equal(text.figures.length, 1);
    assert.equal(figureFor(text, 'widget', { n: 1 }).key, text.widgets[1].key);
    assert.equal(figureFor(text, 'widget', { n: 3 }), null);
  });
});

describe('the AST is made once, with keys that never change', () => {
  test('the same text gives the same keys, every time', () => {
    const md = 'Para **one**.\n\n![x](/uploads/x.svg)\n\n| a | b |\n| - | - |\n| 1 | 2 |';
    const keys = (nodes) => nodes.flatMap((n) => [n.key, ...keys(n.children || [])]);
    const first = astFor('row-a', md);
    assert.equal(astFor('row-a', md), first, 'kept, not made again');
    // Even when made again (another row, the cache gone), a row's keys are its own and the same.
    const again = astFor('row-a', `${md}`);
    assert.deepEqual(keys(again), keys(first));
    assert.ok(keys(first).every((k) => k.startsWith('row-a:')));
    const other = astFor('row-b', md);
    assert.deepEqual(keys(other).map((k) => k.split(':')[1]), keys(first).map((k) => k.split(':')[1]));
    assert.notDeepEqual(keys(other), keys(first));
  });
});
