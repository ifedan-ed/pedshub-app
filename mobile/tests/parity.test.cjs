// The app re-implements some of the website's logic for the phone. These
// tests run the website's own code (frontend/src) and the app's (src/lib) on
// the same inputs and require the same answers. Plain Node: `npm test`.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src');
const web = (file) => import(pathToFileURL(path.join(WEB, file)).href);

/** A function the website defines inside a component file, lifted out with the constants it uses. */
function webFunction(file, names, exportName) {
  const src = fs.readFileSync(path.join(WEB, file), 'utf8');
  const parts = names.map((name) => {
    const m = new RegExp(`^(?:export )?const ${name} = [\\s\\S]*?(?=\\n(?:export |const |function |/\\*\\*|\\n))`, 'm').exec(src);
    if (!m) throw new Error(`${name} not found in ${file}`);
    return m[0].replace(/^export /, '');
  });
  const box = {};
  vm.runInNewContext(`${parts.join('\n')}\nout = ${exportName}`, box);
  // Its answers copied into this realm, so they compare like the app's (NaN kept).
  return (...args) => structuredClone(box.out(...args));
}

// A seeded random, so a failure can be run again.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const WORDS = ['Asthma', 'bronchiolitis', 'Croup', 'cardiology', 'Neonatal jaundice', 'Kawasaki', 'Épiglottitis', 'renal', 'ADHD', 'zinc', 'Anemia', 'anemia', 'B12', '1st year'];

function randomDecks(rand, n) {
  const decks = [];
  for (let i = 1; i <= n; i += 1) {
    const r = rand();
    // Some at the top, most under an earlier deck, a few under a missing one or in a loop.
    const parent = r < 0.3 ? null : r < 0.85 ? Math.ceil(rand() * (i - 1)) || null : r < 0.95 ? 1000 + i : i + 1;
    decks.push({
      id: i, parent_id: parent, title: `${WORDS[Math.floor(rand() * WORDS.length)]} ${Math.floor(rand() * 3)}`,
      card_count: Math.floor(rand() * 90), due: Math.floor(rand() * 9), unseen: rand() < 0.2 ? null : Math.floor(rand() * 40),
    });
  }
  return decks;
}

const shape = (nodes) => nodes.map((n) => ({ id: n.deck.id, depth: n.depth, parent: n.parent ? n.parent.deck.id : null, kids: shape(n.children) }));

describe('decks: the app\'s tree is the website\'s', () => {
  test('forest, open and closed rows, and rolled-up numbers', async () => {
    const site = await web('utils/deckTree.js');
    const app = require('../src/lib/decks.ts');
    const rand = rng(20261004);
    for (let round = 0; round < 300; round += 1) {
      const decks = randomDecks(rand, 1 + Math.floor(rand() * 40));
      const siteRoots = site.deckForest(decks.map((d) => ({ ...d })));
      const appRoots = app.deckForest(decks.map((d) => ({ ...d })));
      assert.deepEqual(shape(appRoots), shape(siteRoots));

      // The website keeps the closed decks, the app the open ones: the same rows either way.
      const open = new Set(decks.filter(() => rand() < 0.5).map((d) => d.id));
      const closed = new Set(decks.filter((d) => !open.has(d.id)).map((d) => d.id));
      const siteRows = site.visibleNodes(siteRoots, closed).map((n) => [n.deck.id, n.depth]);
      const appRows = app.visibleNodes(appRoots, open).map((n) => [n.deck.id, n.depth]);
      assert.deepEqual(appRows, siteRows);

      const siteAll = site.visibleNodes(siteRoots, new Set());
      const appAll = app.visibleNodes(appRoots, new Set(decks.map((d) => d.id)));
      for (const key of ['card_count', 'due', 'unseen']) {
        assert.deepEqual(appAll.map((n) => app.rollUp(n, key)), siteAll.map((n) => site.rollUp(n, key)));
      }
    }
  });
});

describe('highlights and cross-references', () => {
  const SAMPLES = [
    'Plain text with no marks.',
    '==Key point== and more.',
    '=={red-flag} bilious vomiting== in a neonate is ==malrotation== until shown otherwise.',
    '=={first-line} amoxicillin== then =={avoid} aspirin==, =={key-number} 9 months==, =={mechanism} hearing one\'s own voice==.',
    '=={unknown} stays a key point== and =={RED-FLAG} capitals are not a name==',
    '=== not a mark === and a==b==c',
    'See [[288|eczema]], [[264#workup|the workup]], [[croup]], [[Label|slug-here]] and [[deck:12|the cards]] or [[deck:7]].',
    '==two\nlines== are not one mark',
  ];

  test('which coloured highlights a text uses', async () => {
    const site = await web('utils/highlights.js');
    const app = require('../src/lib/highlights.ts');
    for (const text of SAMPLES) assert.deepEqual(app.highlightsIn(text).map((h) => h.key), site.highlightsIn(text).map((h) => h.key));
    assert.deepEqual(app.highlightsIn(...SAMPLES).map((h) => h.key), site.highlightsIn(...SAMPLES).map((h) => h.key));
    // The same names, icons, labels and colours.
    assert.deepEqual(app.HIGHLIGHTS.map((h) => [h.key, h.label, h.icon, h.meaning, h.light, h.dark]), site.HIGHLIGHTS.map((h) => [h.key, h.label, h.icon, h.meaning, h.light, h.dark]));
  });

  test('a cross-reference reduced to its words', () => {
    const sitePlain = webFunction('components/RichText.jsx', ['WIKI_LINK', 'DECK_LINK', 'plainWikiText'], 'plainWikiText');
    const app = require('../src/lib/highlights.ts');
    for (const text of SAMPLES) assert.equal(app.plainWikiText(text), sitePlain(text));
  });

  test('key points marked where the website marks them', async () => {
    const site = fs.readFileSync(path.join(WEB, 'utils/keyPoints.js'), 'utf8');
    const KEY = new RegExp(/const KEY = \/(.*)\/g/.exec(site)[1], 'g');
    const NAMED = new RegExp(/const NAMED = \/(.*)\//.exec(site)[1]);
    const { HIGHLIGHT_BY_KEY } = await web('utils/highlights.js');
    const siteMarks = (text) => [...text.matchAll(KEY)].map(([, phrase]) => {
      const named = NAMED.exec(phrase);
      return named && HIGHLIGHT_BY_KEY[named[1]] ? [named[1], phrase.slice(named[0].length)] : ['', phrase];
    });
    const MarkdownIt = require('markdown-it');
    const app = require('../src/lib/highlights.ts');
    const md = new MarkdownIt({ typographer: true }).use(app.keyPointsPlugin);
    const appMarks = (text) => {
      const out = [];
      for (const block of md.parse(text, {})) {
        let inMark = null;
        for (const t of block.children || []) {
          if (t.type === 'mark_open') inMark = [t.meta.kind, ''];
          else if (t.type === 'mark_close') { out.push(inMark); inMark = null; } else if (inMark) inMark[1] += t.content;
        }
      }
      return out;
    };
    assert.ok(SAMPLES.flatMap(siteMarks).length > 6);
    for (const text of SAMPLES.filter((t) => !t.includes('[['))) {
      // markdown-it's typographer turns ' into ’ inside the words; compare the words as written.
      assert.deepEqual(appMarks(text).map(([k, w]) => [k, w.replace(/’/g, "'")]), siteMarks(text));
    }
  });
});

describe('checking a card: the app grades as the website does', () => {
  test('ordering, matching and list scores and result lines', async () => {
    const site = await web('utils/cardGrading.js');
    const app = require('../src/lib/grading.ts');
    const rand = rng(4242);
    const shuffle = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    for (let round = 0; round < 500; round += 1) {
      const n = Math.floor(rand() * 7);
      const arranged = shuffle(n);
      assert.equal(app.orderingScore(arranged), site.orderingScore(arranged));
      assert.deepEqual(app.orderingMarks(arranged), site.orderingMarks(arranged));
      const pairs = [...Array(n)].map((_, i) => ({ left: `L${i}`, right: `R${i}` }));
      const chosen = Object.fromEntries(pairs.map((_, i) => [i, rand() < 0.2 ? null : Math.floor(rand() * n)]));
      assert.equal(app.matchingScore(pairs, chosen), site.matchingScore(pairs, chosen));
      const marks = [...Array(n)].map(() => rand() < 0.5);
      assert.equal(app.listScore(marks), site.listScore(marks));
      for (const type of ['ordering', 'matching', 'list_recall', 'basic']) {
        const answer = { arrangement: arranged, chosen, typed: '', marks };
        assert.equal(app.resultLine(type, { matching: { pairs } }, answer), site.resultLine(type, { matching: { pairs } }, answer));
      }
    }
  });

  test('which list items the typing already names', async () => {
    const site = await web('utils/cardGrading.js');
    const app = require('../src/lib/grading.ts');
    const items = ['Erythema marginatum', 'Carditis', 'Polyarthritis', 'Sydenham chorea', 'Subcutaneous nodules', 'Fièvre', 'IgA'];
    const typings = ['', 'carditis', 'erythema\nchorea, nodules', 'Erythema marginatum; arthritis', 'sydenham\nPOLYARTHRITIS\nsubcutaneous nodule', 'fievre', 'iga nephropathy', 'the and of', 'card', 'erythema'];
    for (const typed of typings) assert.deepEqual(app.autoMatchList(items, typed), site.autoMatchList(items, typed), typed);
  });

  test('a typed answer against the card', () => {
    const siteSame = webFunction('pages/FlashcardStudyPage.jsx', ['sameAnswer'], 'sameAnswer');
    const app = require('../src/lib/grading.ts');
    const cases = [['Kawasaki', 'kawasaki'], ['kawasaki.', 'Kawasaki'], ['  Kawasaki   disease ', 'Kawasaki disease'], ['croup', 'Croup|laryngotracheobronchitis'],
      ['laryngotracheobronchitis', 'Croup|laryngotracheobronchitis'], ['', ''], ['x', ''], ['Sjögren', 'Sjogren'], ['a', 'a||b']];
    for (const [a, b] of cases) assert.equal(app.sameAnswer(a, b), siteSame(a, b), `${a} / ${b}`);
  });
});

describe('dates and presets as the website words them', () => {
  test('exam label', async () => {
    const site = await web('utils/examDate.js');
    const app = require('../src/lib/examDate.ts');
    const now = new Date(2026, 9, 4, 21, 30);
    for (const iso of ['2026-10-04', '2026-10-05', '2026-11-20', '2027-03-12', '2026-09-01', 'nonsense', '', null]) {
      assert.equal(app.examLabel(iso, now), site.examLabel(iso, now));
      assert.equal(app.daysUntil(iso, now), site.daysUntil(iso, now));
    }
    assert.equal(app.todayIso(now), site.todayIso(now));
  });

  test('preset summary', () => {
    const siteSummary = webFunction('components/study/PresetsPanel.jsx', ['pct', 'steps', 'summary'], 'summary');
    const app = require('../src/lib/presets.ts');
    const configs = [
      { new_per_day: 20, reviews_per_day: 200, desired_retention: 0.9, learning_steps: [1, 10], maximum_interval: 36500 },
      { new_per_day: 0, reviews_per_day: 9999, desired_retention: 0.85, learning_steps: [10, 60, 1440, 2880], maximum_interval: 180 },
      { new_per_day: 5, reviews_per_day: 50, desired_retention: 0.97, learning_steps: [], maximum_interval: 36499 },
    ];
    for (const c of configs) assert.equal(app.summary(c), siteSummary(c));
  });
});

describe('study settings and card lists word things as the website does', () => {
  test('learning steps written and read', () => {
    const siteText = webFunction('pages/StudySettingsPage.jsx', ['stepsText'], 'stepsText');
    const siteParse = webFunction('pages/StudySettingsPage.jsx', ['parseSteps'], 'parseSteps');
    const DS = require('../src/lib/deckStudy.ts');
    for (const steps of [[], [1, 10], [10, 60, 1440, 2880], [0.5, 90, 2160]]) assert.equal(DS.stepsText(steps), siteText(steps));
    for (const text of ['1m 10m', '1h 1d', '10, 60', '15m  2h 3d', '1x', '', ' 5 ', '1.5h', '2D 3H']) {
      assert.deepEqual(DS.parseSteps(text), siteParse(text), text);
    }
  });

  test('when a card is due', () => {
    const siteWhen = webFunction('pages/MyCardsPage.jsx', ['when'], 'when');
    const DS = require('../src/lib/deckStudy.ts');
    const now = Date.now();
    for (const due of [null, now - 86400000, now + 3600000, now + 86400000, now + 1.4 * 86400000, now + 30 * 86400000]) {
      const card = { due_at: due === null ? null : new Date(due).toISOString() };
      assert.equal(DS.dueText(card, now), siteWhen(card));
    }
  });
});

describe('the session calculator works out what the website does', () => {
  test('answers, errors and how a result is shown', async () => {
    const site = await web('utils/calculator.js');
    const app = require('../src/lib/calc.ts');
    const tools = fs.readFileSync(path.join(WEB, 'components/QuizTools.jsx'), 'utf8');
    // The website shows a result with exactly this call; the test fails if it changes.
    assert.ok(tools.includes("calculate(expression).toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 })"));
    const siteShow = (v) => v.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 });
    const outcome = (fn) => { try { return { value: fn() }; } catch (e) { return { error: e.message }; } };
    const rand = rng(777);
    const atoms = ['0', '1', '2', '3.5', '.25', '10', '7', '1000', '0.1', '1e3'];
    const ops = ['+', '-', '*', '/', '^', '×', '÷'];
    const make = (depth) => {
      if (depth <= 0 || rand() < 0.3) return atoms[Math.floor(rand() * atoms.length)];
      const r = rand();
      if (r < 0.15) return `(${make(depth - 1)})`;
      if (r < 0.25) return `-${make(depth - 1)}`;
      return `${make(depth - 1)}${ops[Math.floor(rand() * ops.length)]}${make(depth - 1)}`;
    };
    const fixed = ['', ' ', '2+', '(1', '1)', '1/0', '2^1024', '9^9^9', '-(-3)', '1e5', 'abc', '((((1))))', '0.1+0.2', '1/3', '123456789*987654321', '2^-30', '2^70', '-0*5'];
    const cases = [...fixed, ...Array.from({ length: 800 }, () => make(4))];
    for (const expr of cases) {
      const a = outcome(() => app.calculate(expr));
      const b = outcome(() => site.calculate(expr));
      assert.deepEqual(a, b, expr);
      if ('value' in a) assert.equal(app.showResult(a.value), siteShow(b.value), expr);
    }
    // The app's keypad writes − for minus; it means what - means on the website.
    assert.equal(app.calculate('7−2×3'), site.calculate('7-2*3'));
  });
});

describe('the words a search was for are marked where the website marks them', () => {
  const VOCAB = ['rash', 'Rash', 'thrash', 'seizure', 'seizures', 'febrile', 'of', 'to', 'Épiglottitis', 'épiglottitis',
    'anti-inflammatory', 'inflammatory', 'B12', 'b12', '1st', 'dose', 'dosed', 'IgA', 'Kawasaki', 'café', 'naïve', 'x.y', 'c++', '(a|b)', 'mg/kg'];
  const SEPARATORS = [' ', ' ', ', ', '. ', '-', '—', '\n', '/', '(', ') ', '"', '’s ', ''];

  /** The website's plugin on one text node, as the app's pieces: [text, marked]. */
  const siteSplit = (site, query, value) => {
    const tree = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value }] }] };
    site.default(query)(tree);
    return tree.children[0].children.map((n) => (n.type === 'searchHit' ? [n.children[0].value, true] : [n.value, false]));
  };

  test('the words picked out of a query', async () => {
    const site = await web('utils/searchHit.js');
    const app = require('../src/lib/searchHit.ts');
    const rand = rng(20261008);
    const queries = ['', '   ', '?? -- !', 'approach to a rash', 'Rash rash RASH', 'seizure seizures', 'one two three four five six seven eight nine ten', 'x.y c++ (a|b)'];
    for (let i = 0; i < 400; i += 1) {
      const n = Math.floor(rand() * 8);
      queries.push(Array.from({ length: n }, () => VOCAB[Math.floor(rand() * VOCAB.length)] + SEPARATORS[Math.floor(rand() * SEPARATORS.length)]).join(''));
    }
    for (const query of queries) assert.deepEqual(app.termsOf(query), site.termsOf(query), query);
    assert.deepEqual(app.termsOf(null), site.termsOf(null));
  });

  test('what is marked in a piece of text, and what is not', async () => {
    const site = await web('utils/searchHit.js');
    const app = require('../src/lib/searchHit.ts');
    const rand = rng(81006202);
    const words = (n) => Array.from({ length: n }, () => VOCAB[Math.floor(rand() * VOCAB.length)] + SEPARATORS[Math.floor(rand() * SEPARATORS.length)]).join('');
    let marked = 0;
    for (let i = 0; i < 600; i += 1) {
      const query = words(1 + Math.floor(rand() * 4));
      const value = words(Math.floor(rand() * 30));
      const appPieces = app.splitHits(value, app.hitPattern(query)).map((p) => [p.text, p.hit]);
      assert.deepEqual(appPieces, siteSplit(site, query, value), JSON.stringify({ query, value }));
      marked += appPieces.filter(([, hit]) => hit).length;
    }
    // Enough of them marked something for the comparison to mean anything.
    assert.ok(marked > 500, `only ${marked} marks`);
  });
});

describe('a chat\'s length: the app says what the website says', () => {
  test('the same notice for the same length, limit and share', async () => {
    const site = await web('utils/conversationLength.js');
    const app = require('../src/lib/conversationLength.ts');
    const rand = rng(20261009);
    for (let round = 0; round < 500; round += 1) {
      const limit = [null, 0, 100, 1000, 120000][Math.floor(rand() * 5)];
      const used = Math.floor(rand() * 1.3 * (limit || 1000));
      const draft = rand() < 0.5 ? 0 : Math.floor(rand() * 0.3 * (limit || 1000));
      const args = { used, draft, limit, warnShare: rand() < 0.5 ? 0.9 : undefined, what: rand() < 0.5 ? 'chat' : 'conversation',
        kept: rand() < 0.5 ? 'This one is kept.' : '' };
      assert.deepEqual(app.lengthNotice(args), site.lengthNotice(args));
    }
    const messages = [{ content: 'abc' }, { content: null }, { content: 'de' }];
    assert.equal(app.conversationSize(messages, ' f '), site.conversationSize(messages, ' f '));
  });
});
