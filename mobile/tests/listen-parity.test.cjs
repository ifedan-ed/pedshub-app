// Listen in the app reads along exactly as the website does: its plan,
// tokens, word search, timings and tables are the app's own copies
// (src/lib/listen) of the website's functions (frontend/src/components/
// listen), and here both run on the same inputs and must give the same
// answers. Plain Node: `npm test`.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'listen');
const web = (file) => import(pathToFileURL(path.join(WEB, file)).href);
// readAlongTable.js imports './readAlong' without an extension, which a
// browser bundler resolves and Node does not: loaded with that one path
// written out in full.
async function webTable() {
  const src = fs.readFileSync(path.join(WEB, 'readAlongTable.js'), 'utf8')
    .replace(/from '\.\/readAlong'/, `from '${pathToFileURL(path.join(WEB, 'readAlong.js')).href}'`);
  return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
}

const app = require('../src/lib/listen/readAlong.ts');
const appTable = require('../src/lib/listen/readAlongTable.ts');
const appPlan = require('../src/lib/listen/plan.ts');
const { ApiError } = require('../src/lib/api.ts');

// A seeded random, so a failure can be run again.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

const PIECES = ['PaCO2', '≥', '45', 'mm', 'Hg;', 'τ', '=', 'R', '×', 'C', '(see', '[3]).', 'O₂', 'mg/kg,', '92%', 'Give', '0.15',
  'Dexamethasone', 'dexamethasone', 'the', 'The', 'croup', '+', '−', 'µg', 'Épiglottitis', 'SpO2', '—', 'x²', 'RVH,', 'RAD', '1st', 'naïve', '①'];
const randomText = (rand, n) => Array.from({ length: n }, () => pick(rand, PIECES)).join(pick(rand, [' ', ' ', '  ', '\n', ' – ']));

describe('tokens: the app cuts text where the website does', () => {
  test('the website\'s own cases', async () => {
    const site = await web('readAlong.js');
    for (const text of ['PaCO2 ≥ 45 mm Hg; τ = R × C (see [3]).', 'O₂', 'mg/kg, 92%', '', 'Give 0.15 mg/kg when SpO2 ≥ 92%.',
      'x² + y² = 1', '🙂 emoji and 𝛼', 'a—b–c-d', 'ﬁve ligature']) {
      assert.deepEqual(app.tokenize(text), site.tokenize(text), text);
    }
  });

  test('seeded random text', async () => {
    const site = await web('readAlong.js');
    const rand = rng(20261010);
    for (let round = 0; round < 400; round += 1) {
      const text = randomText(rand, 1 + Math.floor(rand() * 30));
      assert.deepEqual(app.tokenize(text), site.tokenize(text), text);
    }
  });
});

/** A section's tokens and a map of its words, some found, some not, some repeated, some far ahead. */
function randomSection(rand) {
  const tokens = [];
  const n = 20 + Math.floor(rand() * 200);
  for (let i = 0; i < n; i += 1) tokens.push({ t: pick(rand, ['give', 'the', 'croup', 'dexamethasone', '0', '15', 'mg', 'kg', '≥', '=', 'rvh', 'o2']) });
  const pieces = [];
  let at = 0;
  const count = 1 + Math.floor(rand() * 4);
  for (let p = 0; p < count; p += 1) {
    const words = [];
    const length = 1 + Math.floor(rand() * 40);
    for (let w = 0; w < length; w += 1) {
      const r = rand();
      let shown;
      if (r < 0.1) shown = null;
      else if (r < 0.2) shown = 'nowhere';
      else if (r < 0.3) shown = '0.15 mg/kg';
      else if (r < 0.35) at += Math.floor(rand() * 90);
      if (shown === undefined) {
        const token = tokens[Math.min(tokens.length - 1, at)];
        at += 1;
        shown = token.t;
      }
      words.push([w * 5, w * 5 + 4, Math.floor(w / 6), shown]);
    }
    pieces.push({ chars: length * 5, words, sentences: [] });
  }
  return { tokens, pieces };
}

describe('finding the words: the same tokens for the same map', () => {
  test('repeated words, words not found, and the 60-token window', async () => {
    const site = await web('readAlong.js');
    assert.equal(app.WINDOW, site.WINDOW);
    const rand = rng(1717);
    for (let round = 0; round < 300; round += 1) {
      const { tokens, pieces } = randomSection(rand);
      const index = { tokens };
      const mine = app.locate(index, pieces);
      assert.deepEqual(mine, site.locate(index, pieces));
      const probe = Math.floor(rand() * tokens.length);
      assert.deepEqual(app.wordForToken(mine, probe), site.wordForToken(mine, probe));
    }
  });
});

function randomPiece(rand) {
  const n = Math.floor(rand() * 30);
  const words = [];
  let at = 0;
  let sentence = 0;
  for (let i = 0; i < n; i += 1) {
    const len = 1 + Math.floor(rand() * 12);
    words.push([at, at + len, sentence, 'w']);
    at += len + 1;
    if (rand() < 0.2) sentence += 1;
  }
  const piece = { chars: Math.max(1, at), words };
  if (rand() < 0.5) {
    let t = 0;
    piece.times = words.map(() => { const s = t; t += 0.1 + rand() * 0.5; return [s, t - 0.05]; });
    if (rand() < 0.2) piece.times.pop(); // a count that does not match: not timed
  }
  if (rand() < 0.5) piece.duration = rand() * 60;
  return piece;
}

describe('time: when each word is said, and where a time falls', () => {
  test('wordTimes, timed, wordAt, sentenceStarts, measuredRate and clock', async () => {
    const site = await web('readAlong.js');
    assert.equal(app.CHARS_PER_SECOND, site.CHARS_PER_SECOND);
    const rand = rng(424242);
    for (let round = 0; round < 400; round += 1) {
      const piece = randomPiece(rand);
      const duration = rand() < 0.3 ? 0 : rand() * 40;
      const times = app.wordTimes(piece, duration);
      assert.deepEqual(times, site.wordTimes(piece, duration));
      assert.equal(app.timed(piece), site.timed(piece));
      for (const t of [-1, 0, rand() * 10, rand() * 60, 1e9]) assert.equal(app.wordAt(times, t), site.wordAt(times, t));
      assert.deepEqual(app.sentenceStarts(piece), site.sentenceStarts(piece));
      assert.equal(app.measuredRate(piece, duration), site.measuredRate(piece, duration));
      const seconds = rand() * 4000 - 5;
      assert.equal(app.clock(seconds), site.clock(seconds));
    }
  });

  test('timeline and pieceAt', async () => {
    const site = await web('readAlong.js');
    const rand = rng(99);
    for (let round = 0; round < 300; round += 1) {
      const pieces = Array.from({ length: Math.floor(rand() * 6) }, () => randomPiece(rand));
      const known = {};
      pieces.forEach((_p, i) => { if (rand() < 0.4) known[i] = rand() * 30; });
      const rate = rand() < 0.5 ? undefined : 4 + rand() * 30;
      const line = app.timeline(pieces, known, rate);
      assert.deepEqual(line, site.timeline(pieces, known, rate));
      for (const s of [-3, 0, rand() * line.total, line.total, line.total + 9]) assert.deepEqual(app.pieceAt(line, s), site.pieceAt(line, s));
    }
  });
});

// The website's own table case (readAlongTable.test.js): "Lesion | Pulmonary
// blood flow | ECG", the server's map copied from its output.
const TABLE_PIECE = {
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
const CELLS = [['Lesion', 'Pulmonary blood flow', 'ECG'], ['Tetralogy of Fallot', 'Decreased', 'RAD, RVH, RVH strain'], ['TAPVR, obstructed', '—', 'RVH']];

describe('tables: the same cell, the same word, the same tap', () => {
  test('locateCells on the website\'s case and on shuffled cells', async () => {
    const site = await webTable();
    const tokensOf = (cells) => (at) => app.tokenize(cells[at[0]]?.[at[1]] || '');
    assert.deepEqual(appTable.locateCells(TABLE_PIECE, tokensOf(CELLS)), site.locateCells(TABLE_PIECE, tokensOf(CELLS)));
    const rand = rng(31337);
    for (let round = 0; round < 200; round += 1) {
      const cells = CELLS.map((row) => row.map((c) => (rand() < 0.2 ? '' : rand() < 0.2 ? `${c} ${c}` : c)));
      assert.deepEqual(appTable.locateCells(TABLE_PIECE, tokensOf(cells)), site.locateCells(TABLE_PIECE, tokensOf(cells)));
    }
  });

  test('cellHit for every cell, and cellScrollLeft', async () => {
    const site = await webTable();
    const second = {
      chars: 30,
      words: [[0, 5, 0, 'Other', [3, 0]], [6, 9, 1, 'ECG', [0, 2]], [10, 13, 1, 'LVH', [3, 2]]],
      sentences: [[0, 5, 'table', { n: 0, row: 3 }], [6, 13, 'table', { n: 0, row: 3 }]],
    };
    for (const pieces of [[TABLE_PIECE], [TABLE_PIECE, second], [second], []]) {
      for (let n = 0; n < 2; n += 1) {
        for (let r = 0; r < 5; r += 1) {
          for (let c = 0; c < 4; c += 1) assert.deepEqual(appTable.cellHit(pieces, n, r, c), site.cellHit(pieces, n, r, c), `${n} ${r} ${c}`);
        }
      }
    }
    const rand = rng(5);
    for (let round = 0; round < 200; round += 1) {
      const box = { left: rand() * 50, right: 200 + rand() * 300 };
      box.width = box.right - box.left;
      const left = rand() * 900 - 300;
      const width = rand() * 400;
      const cell = { left, right: left + width, width };
      const scroll = rand() * 500;
      assert.equal(appTable.cellScrollLeft(box, cell, scroll), site.cellScrollLeft(box, cell, scroll));
    }
  });
});

describe('the plan: what is read, in what order, and the refusals', () => {
  test('playOrder: the introduction, each section then its children, never References', async () => {
    const site = await web('listenPlan.js');
    const rand = rng(8);
    for (let round = 0; round < 300; round += 1) {
      const sections = [];
      const n = Math.floor(rand() * 12);
      for (let i = 0; i < n; i += 1) {
        const parent = rand() < 0.4 && sections.length ? pick(rand, sections).id : null;
        const title = rand() < 0.1 ? pick(rand, ['References', 'references']) : `Part ${i}`;
        sections.push({ id: `s${i}`, title, slug: rand() < 0.05 ? 'references' : `part-${i}`, parent_id: parent });
      }
      const article = { title: 'Croup', summary: rand() < 0.5 ? 'A summary.' : rand() < 0.5 ? '  ' : null, content: rand() < 0.5 ? 'Intro.' : '' };
      assert.deepEqual(appPlan.playOrder(article, sections), site.playOrder(article, sections));
    }
    assert.equal(appPlan.INTRO, site.INTRO);
    assert.equal(appPlan.SPEED_KEY, site.SPEED_KEY);
  });

  test('errorKey: the server\'s code, as the app\'s API client carries it', async () => {
    const site = await web('listenPlan.js');
    for (const code of ['listen_off', 'listen_paused', 'listen_failed', 'Not found', '']) {
      // The website reads axios's `response.data.detail`; the app's client
      // carries the same detail as its ApiError's message (lib/api.ts).
      assert.equal(appPlan.errorKey(new ApiError(503, code)), site.errorKey({ response: { data: { detail: code } } }), code);
    }
    assert.equal(appPlan.errorKey(new ApiError(0, 'No connection — check your network')), site.errorKey(new Error('Network Error')));
    assert.equal(appPlan.errorKey(null), site.errorKey(null));
  });

  test('fill: {n} and {total} in the admin\'s phrase', async () => {
    const site = await web('listenPlan.js');
    for (const [template, values] of [['Section {n} of {total}', { n: 2, total: 9 }], ['{n}/{total} {other}', { n: 1, total: 1 }], [null, {}], ['', { n: 3 }]]) {
      assert.equal(appPlan.fill(template, values), site.fill(template, values));
    }
  });
});
