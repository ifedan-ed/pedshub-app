// What the read-along lights (src/lib/listen/paint), for the text the screen
// draws: the sentence, the word only when timed, a figure's outline, a
// table's row, cell and word; where a tap on a sentence or a cell reads
// from. The website's rules (useReadAlong.js `paint` and `onClick`).
require('./ts-hook.cjs');
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const apiModule = require('../src/lib/api.ts');
const maps = require('../src/lib/listen/maps.ts');
const paint = require('../src/lib/listen/paint.ts');
const { sectionText } = require('../src/lib/listen/pageText.ts');

const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((done) => setImmediate(done)); };

const MD = 'Give **0.15 mg/kg** when needed. Watch for an hour.\n\n![The steeple sign](/uploads/media/steeple.svg)\n\n'
  + '| Score | Where |\n| --- | --- |\n| Mild | Home |\n| Severe | Resus room |';
const text = sectionText([
  { kind: 'plain', row: 't1', key: 't1', text: 'Treatment' },
  { kind: 'markdown', row: 'r1', text: MD },
]);
const W = (s, e, sentence, shown, cell) => (cell ? [s, e, sentence, shown, cell] : [s, e, sentence, shown]);
// Piece 0, timed: the title and the two sentences. Piece 1, untimed: the
// figure, the table's lead-in and its rows.
const PIECES = [
  {
    chars: 70,
    words: [W(0, 9, 0, 'Treatment'), W(11, 15, 1, 'Give'), W(16, 40, 1, '0.15 mg/kg'), W(41, 45, 1, 'when'), W(46, 53, 1, 'needed.'),
      W(54, 59, 2, 'Watch'), W(60, 63, 2, 'for'), W(64, 66, 2, 'an'), W(67, 72, 2, 'hour.')],
    sentences: [[0, 9, 'title', null], [11, 53, 'text', null], [54, 72, 'text', null]],
    times: [[0, 0.5], [0.6, 0.8], [0.9, 2], [2.1, 2.3], [2.4, 2.9], [3, 3.3], [3.4, 3.5], [3.6, 3.7], [3.8, 4.2]],
    duration: 4.5,
  },
  {
    chars: 90,
    words: [W(0, 7, 0, null), W(8, 11, 0, null), W(12, 20, 1, null),
      W(21, 25, 2, 'Mild', [1, 0]), W(26, 32, 2, 'Where', [0, 1]), W(33, 37, 2, 'Home', [1, 1]),
      W(38, 44, 3, 'Severe', [2, 0]), W(45, 51, 3, 'Where', [0, 1]), W(52, 57, 3, 'Resus', [2, 1]), W(58, 62, 3, 'room', [2, 1])],
    sentences: [[0, 11, 'figure', { src: '/uploads/media/steeple.svg', n: 0 }], [12, 20, 'table', { n: 0 }],
      [21, 37, 'table', { n: 0, row: 1 }], [38, 62, 'table', { n: 0, row: 2 }]],
    times: null,
    duration: null,
  },
];

let jumps;
beforeEach(async () => {
  maps.resetMaps();
  apiModule.api.get = async () => ({ count: 2, pieces: PIECES.map((p) => ({ ...p })) });
  jumps = [];
  paint.begin({ articleId: 7, order: ['intro', 'sec'], textOf: (id) => (id === 'sec' ? text : null), onJump: (...a) => jumps.push(a) });
  await maps.loadMap(7, 'sec');
  await flush();
});

const key = (t) => text.nodes.find((n) => n.text === t).key;
const at = (piece, time, duration = 0) => ({ section: 1, sectionId: 'sec', piece, time, duration, playing: true });

describe('prose', () => {
  test('the sentence across its runs, and the timed word in it', () => {
    paint.show(at(0, 1.0, 4.5)); // "0.15 mg/kg"
    assert.equal(paint.nodeLit('sec', key('Give ')), '0-5');
    assert.equal(paint.nodeLit('sec', key('0.15 mg/kg')), '0-10|0-10');
    // To the last word's end, as the website's Range: the full stop is not a word.
    assert.equal(paint.nodeLit('sec', key(' when needed. Watch for an hour.')), '0-12');
    assert.equal(paint.nodeLit('sec', 't1'), '');
    assert.equal(paint.target().row, 'r1');
    assert.equal(paint.target().block, 0);
  });

  test('the next sentence in the same run', () => {
    paint.show(at(0, 3.85, 4.5)); // "hour."
    assert.equal(paint.nodeLit('sec', key('Give ')), '');
    assert.equal(paint.nodeLit('sec', key(' when needed. Watch for an hour.')), '14-31|27-31');
    assert.ok(paint.target().fraction > 0.2);
  });

  test('the title, lit as a sentence', () => {
    paint.show(at(0, 0.1, 4.5));
    assert.equal(paint.nodeLit('sec', 't1'), '0-9|0-9');
  });

  test('no word without the voice\'s own timings: only the sentence moves', async () => {
    const piece = maps.mapNow(7, 'sec').pieces[0];
    piece.times = null;
    paint.show(at(0, 4.4, 4.5));
    assert.equal(paint.nodeLit('sec', key(' when needed. Watch for an hour.')), '14-31');
  });

  test('another section is never lit; nothing is lit after the end', () => {
    paint.show(at(0, 1.0, 4.5));
    assert.equal(paint.nodeLit('intro', key('Give ')), '');
    paint.show(null);
    assert.equal(paint.nodeLit('sec', key('Give ')), '');
    assert.equal(paint.target(), null);
  });
});

describe('figures and tables', () => {
  test('the figure being described is outlined, found by its address', () => {
    paint.show(at(1, 0.1));
    assert.equal(paint.elementLit('sec', text.figures[0].key), true);
    assert.equal(paint.nodeLit('sec', key('Give ')), '');
  });

  test('a table\'s lead-in outlines the table', () => {
    // Untimed: words spaced by characters over chars/15 s; "Table" at 12/90.
    paint.show(at(1, 12.5 / 15));
    assert.equal(paint.elementLit('sec', text.tables[0].key), true);
  });

  test('a row: the row tinted, the cell being said as a sentence, no word without timings', () => {
    paint.show(at(1, 33.5 / 15)); // "Home", row 1 col 1
    const table = text.tables[0].key;
    assert.equal(paint.rowLit('sec', table, 1), true);
    assert.equal(paint.cellLit('sec', table, 1, 1), 'cell');
    assert.equal(paint.cellLit('sec', table, 1, 0), 'row');
    assert.equal(paint.cellLit('sec', table, 2, 0), '');
    assert.equal(paint.target().table.col, 1);
  });

  test('a row with timings lights the word in the cell', () => {
    const piece = maps.mapNow(7, 'sec').pieces[1];
    piece.times = piece.words.map((_w, i) => [i, i + 0.9]);
    paint.show(at(1, 9.2)); // "room" in "Resus room"
    assert.equal(paint.cellLit('sec', text.tables[0].key, 2, 1), 'cell:6-10');
  });
});

describe('taps', () => {
  test('a run is cut where its sentences start; a tap reads from the sentence\'s first word', () => {
    const parts = paint.segmentsFor('sec', key(' when needed. Watch for an hour.'));
    assert.deepEqual(parts.map((p) => p.start), [0, 14]);
    paint.tapSegment('sec', parts[1]);
    assert.deepEqual(jumps.pop(), [1, 0, 3]);
    paint.tapSegment('sec', parts[0]);
    assert.deepEqual(jumps.pop(), [1, 0, 0.6]);
  });

  test('a tap on a cell: a body cell from its sentence, an empty one from its row, a header from the lead-in', () => {
    const table = text.tables[0].key;
    paint.tapCell('sec', table, 2, 1);
    // Piece 1 is untimed: "Severe" starts at 38 of 90 characters, over 6 s.
    assert.deepEqual(jumps.pop(), [1, 1, (6 * 38) / 90]);
    paint.tapCell('sec', table, 0, 0);
    assert.deepEqual(jumps.pop(), [1, 1, (6 * 12) / 90]);
  });

  test('nothing to tap once Listen has stopped', () => {
    paint.end();
    assert.deepEqual(paint.segmentsFor('sec', key('Give ')), []);
    assert.equal(paint.nodeSnapshot('sec', key('Give ')), '');
  });
});
