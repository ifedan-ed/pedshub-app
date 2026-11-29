// AI Mode's answer as it is written (src/lib/aiStream.ts, lib/streamMarkdown,
// lib/streamFollow, src/app/(app)/ai.tsx): the stream read from pieces of
// any size, its events told as they come, the turn settled as POST
// …/messages would settle it; only the finished parts of the markdown shown;
// the screen following the end of the answer until the person scrolls up.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { askAiStream, sseReader, StreamDropped } = require('../src/lib/aiStream.ts');
const { ApiError, configure } = require('../src/lib/api.ts');
const { citedSoFar, liveBlocks, markdownBlocks, readyMarkdown } = require('../src/lib/streamMarkdown.ts');
const { createSteadyReveal, nextReveal, REVEAL } = require('../src/lib/steadyReveal.ts');
const { stripPictureMarkers, tailRoom, TAIL_SLACK } = require('../src/lib/aiReading.ts');

const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

/** An XMLHttpRequest that answers with status, headers and the body in pieces, as React Native's grows responseText. */
function fakeXhr({ status = 200, type = 'text/event-stream; charset=utf-8', pieces = [], headers = {}, fail = false }, log) {
  return () => {
    const xhr = {
      status: 0, responseText: '', onprogress: null, onload: null, onerror: null, sent: {},
      open(method, url) { log.push([method, url]); },
      setRequestHeader(k, v) { this.sent[k] = v; },
      getResponseHeader(k) { return ({ 'content-type': type, ...headers })[k.toLowerCase()] ?? null; },
      send(body) {
        log.push(['body', body, this.sent]);
        setTimeout(() => {
          xhr.status = status;
          for (const p of pieces) { xhr.responseText += p; xhr.onprogress?.(); }
          if (fail) xhr.onerror?.(); else xhr.onload?.();
        }, 0);
      },
    };
    return xhr;
  };
}

configure('https://pedshub.test', { access: 'tok', refresh: '' }, () => {}, () => {});

test('sseReader reads events from pieces cut anywhere', () => {
  const text = event('status', { message: 'Searching the library…' }) + event('delta', { text: 'Croup ' }) + 'event: done\r\ndata: {"title":"Croup"}\r\n\r\n';
  for (const size of [1, 3, 7, text.length]) {
    const r = sseReader();
    const got = [];
    for (let i = 0; i < text.length; i += size) got.push(...r.push(text.slice(i, i + size)));
    got.push(...r.push('', true));
    assert.deepEqual(got.map((e) => e.event), ['status', 'delta', 'done']);
    assert.deepEqual(got[1].data, { text: 'Croup ' });
  }
});

test('the stream is asked for, each event told as it comes, and the answer kept is what it settles with', async () => {
  const log = [];
  const done = { title: 'Croup', message: { id: 9, role: 'assistant', content: 'Croup is viral.' } };
  const text = event('status', { message: 'Searching the library…' }) + event('text', { text: 'Croup' }) + event('delta', { text: ' is viral.' }) + event('done', done);
  const seen = [];
  const res = await askAiStream(5, { message: 'croup?', image: null }, (type, data) => seen.push([type, data]),
    fakeXhr({ pieces: [text.slice(0, 30), text.slice(30, 31), text.slice(31)] }, log));
  assert.deepEqual(res, done);
  assert.deepEqual(log[0], ['POST', 'https://pedshub.test/api/v1/ai/conversations/5/messages/stream']);
  assert.equal(log[1][1], JSON.stringify({ message: 'croup?', image: null }));
  assert.equal(log[1][2].Authorization, 'Bearer tok');
  assert.equal(log[1][2].Accept, 'text/event-stream');
  // Figures by link, as the thread sends them (lib/api.ts FIGURE_LINKS).
  assert.equal(log[1][2]['X-Figure-Links'], '1');
  assert.deepEqual(seen.map(([t]) => t), ['status', 'text', 'delta']);
});

test('a refusal before the stream, an error event after, a drop and no connection are each said', async () => {
  const refusal = { detail: 'This conversation has reached its length limit.' };
  await assert.rejects(askAiStream(5, {}, () => {}, fakeXhr({ status: 413, type: 'application/json', pieces: [JSON.stringify(refusal)] }, [])),
    (e) => e instanceof ApiError && e.status === 413 && e.message === refusal.detail);
  await assert.rejects(askAiStream(5, {}, () => {}, fakeXhr({ pieces: [event('status', { message: 'x' }) +
    event('error', { status: 502, detail: 'AI Mode is temporarily unavailable. Try again in a moment.' })] }, [])),
    (e) => e instanceof ApiError && e.status === 502 && /temporarily unavailable/.test(e.message));
  await assert.rejects(askAiStream(5, {}, () => {}, fakeXhr({ pieces: [event('delta', { text: 'Cro' })] }, [])),
    (e) => e instanceof StreamDropped && e.dropped === true);
  await assert.rejects(askAiStream(5, {}, () => {}, fakeXhr({ status: 0, type: '', fail: true }, [])),
    (e) => e instanceof ApiError && e.status === 0 && !(e instanceof StreamDropped));
});

test('only the finished parts of the markdown are shown, the same as on the website', () => {
  assert.equal(readyMarkdown('Croup **narrows the sub'), 'Croup');
  assert.equal(readyMarkdown('Croup **narrows** the *subglo'), 'Croup **narrows** the');
  assert.equal(readyMarkdown('Read [the croup article](/articles/2'), 'Read');
  assert.equal(readyMarkdown('Causes:\n\n1. Sepsis\n2.'), 'Causes:\n\n1. Sepsis');
  assert.equal(readyMarkdown('Intro\n\n| | Croup | Epi |\n|---|---|---|\n| **Onset** | Days'), 'Intro');
  assert.equal(readyMarkdown('Intro\n\n| | Croup | Epi |\n|---|---|---|\n| **Onset** | Days | Hours |\n| **Co'),
    'Intro\n\n| | Croup | Epi |\n|---|---|---|\n| **Onset** | Days | Hours |');
  assert.equal(readyMarkdown('* Stridor\n* Drooling, dose 2 * 3 mg, my_progress'), '* Stridor\n* Drooling, dose 2 * 3 mg, my_progress');
  const answer = '⚖️ **Croup vs Epiglottitis**\n\n| | Croup | Epiglottitis |\n|---|---|---|\n| **Onset** | Days [1] | Hours |\n\n🎯 **The key difference:** *drools*.';
  let longest = '';
  for (let i = 0; i <= answer.length; i++) {
    const shown = readyMarkdown(answer.slice(0, i));
    assert.ok(shown.startsWith(longest) || longest.startsWith(shown), `${i}: ${JSON.stringify(shown)}`);
    assert.equal((shown.match(/\*\*/g) || []).length % 2, 0, shown);
    if (shown.length > longest.length) longest = shown;
  }
  assert.equal(readyMarkdown(answer), answer);
  const sources = [{ marker: '[[article:7]]' }, { marker: '[[section:7#abc]]' }];
  assert.deepEqual(citedSoFar('B [[section:7#abc]] A [[article:7]] [[article:99]] [[section:7#a', sources).map((s) => s.marker),
    ['[[section:7#abc]]', '[[article:7]]']);
});

// the owner, 2026-11-10: the screen "pushes you down to the image and starts
// writing above it". It no longer follows the answer: the question goes to
// the top once, and room is kept under the answer so it can, shrinking as
// the answer grows so nothing moves.
test('the screen keeps room for the question at the top, shrinking as the answer grows', () => {
  assert.equal(tailRoom(800, 1000, 1100), 800 - 100 + TAIL_SLACK);
  assert.equal(tailRoom(800, 1000, 1300) + 300, tailRoom(800, 1000, 1000) + 0); // what the answer grows, the room gives back
  assert.equal(tailRoom(800, 1000, 3000), 0);   // an answer longer than the screen needs none
  assert.equal(tailRoom(0, 1000, 1100), 0);     // not laid out yet
  assert.equal(tailRoom(800, null, 1100), 0);   // no question yet
});

test('the AI screen does not follow the answer down: it scrolls once, to the question', () => {
  const screen = fs.readFileSync(path.join(__dirname, '..', 'src/app/(app)/ai.tsx'), 'utf8');
  assert.doesNotMatch(screen, /onContentSizeChange/);
  assert.equal((screen.match(/scrollToEnd/g) || []).length, 1); // a thread opened, at its latest question
  assert.match(screen, /scrollTo\(\{ y: Math\.max\(0, questionY - gutter\), animated: true \}\)/);
  assert.match(screen, /<View style=\{\{ height: tail \}\} testID="ai-tail" \/>/);
});

test("a picture's name in the text is never shown raw", () => {
  assert.equal(stripPictureMarkers('A helmet [[picture:7000]] is for moderate deformity.'), 'A helmet is for moderate deformity.');
  assert.equal(stripPictureMarkers('See [[picture:1]][[picture:2]] here'), 'See here');
  const screen = fs.readFileSync(path.join(__dirname, '..', 'src/app/(app)/ai.tsx'), 'utf8');
  assert.match(screen, /const marked = stripPictureMarkers\(revealed\)/);
});

test('the AI screen streams the answer and shows only its finished parts', () => {
  const screen = fs.readFileSync(path.join(__dirname, '..', 'src/app/(app)/ai.tsx'), 'utf8');
  assert.match(screen, /askAiStream<Answered>\(into, \{ message: question, image: null \}, onEvent\)/);
  // Revealed steadily, drawn a block at a time from only the finished markdown.
  assert.match(screen, /const revealed = useSteadyText\(m\.content \|\| "", live\);/);
  assert.match(screen, /liveBlocks\(marked\)\.map\(\(block, i\) =>/);
  assert.match(screen, /<FadeIn key=\{i\} fade><Markdown size=\{15\.5\} cite=\{cite\} live>\{block\}<\/Markdown><\/FadeIn>/);
  assert.match(screen, /\{ \.\.\.res\.message, _key: liveKey \}/); // the kept answer takes the live one's place
  assert.doesNotMatch(screen, /\/messages`, \{ message/);         // never the whole answer at once
});

// The website's fixes and its blocks (frontend/src/utils/streamMarkdown.js):
// the two files are kept the same.
test('a table header whose line has ended waits for its rule and first row', () => {
  assert.equal(readyMarkdown('Intro\n\n| | Croup | Epi |\n'), 'Intro');
  assert.equal(readyMarkdown('Intro\n\n| | Croup | Epi |\n|---|---|---|\n'), 'Intro');
  assert.equal(readyMarkdown('Intro\n\n| A | B |\n|---|---|\n| 1 | 2 |\n'), 'Intro\n\n| A | B |\n|---|---|\n| 1 | 2 |');
  assert.equal(readyMarkdown('Not ~~this'), 'Not');
  assert.equal(readyMarkdown('Before\n\n````\n```\nstill code'), 'Before');
});

test('the answer is drawn in blocks: a finished one never changes, the last one grows', () => {
  const answer = '**Croup vs Epiglottitis**\n\n| | Croup | Epi |\n|---|---|---|\n| Onset | Days [1](pedshub-cite:1) | Hours |\n\n' +
    '1. Stridor\n\n2. Drooling\n\nA closing line with *emphasis*.';
  let before = [];
  for (let i = 0; i <= answer.length; i += 1) {
    const blocks = liveBlocks(answer.slice(0, i));
    before.slice(0, -1).forEach((block, k) => assert.equal(blocks[k], block, `step ${i}: block ${k}`));
    const drawn = blocks.join('\n\n');
    assert.equal((drawn.match(/\*\*/g) || []).length % 2, 0, `step ${i}: ** paired`);
    if (drawn.includes('| Croup |')) assert.match(drawn, /\|---\|---\|---\|\n\| Onset \|/, `step ${i}: a table only with a whole row`);
    before = blocks;
  }
  assert.equal(before.join('\n\n'), answer);
  assert.deepEqual(markdownBlocks('1. Stridor\n\n2. Drool'), ['1. Stridor\n\n2. Drool']);
});

test('a block after a list is its own block from its first character', () => {
  assert.deepEqual(markdownBlocks('1. Stridor\n2. Drooling\n\n>'), ['1. Stridor\n2. Drooling\n\n', '>']);
  assert.deepEqual(markdownBlocks('1. Stridor\n2. Drooling\n\n> Nev'), ['1. Stridor\n2. Drooling\n\n', '> Nev']);
  assert.deepEqual(markdownBlocks('- Viral\n\nA'), ['- Viral\n\n', 'A']);
  // Still undecided: it may be the list's next item or an indented line.
  for (const writing of ['', '  ', '3', '3.', '12', '-', '*']) {
    assert.deepEqual(markdownBlocks(`1. Stridor\n\n${writing}`), [`1. Stridor\n\n${writing}`], JSON.stringify(writing));
  }
  // Decided the other way: the list's own.
  assert.deepEqual(markdownBlocks('1. Stridor\n\n2. Dr'), ['1. Stridor\n\n2. Dr']);
  assert.deepEqual(markdownBlocks('1. Stridor\n\n   at rest'), ['1. Stridor\n\n   at rest']);
  assert.deepEqual(markdownBlocks('1. Stridor\n\n1990 '), ['1. Stridor\n\n', '1990 ']);
});

test('text already drawn never moves from one block to another (it would fade in again)', () => {
  const text = 'Croup:\n\n1. Calm\n2. Score it **Westley**\n3. Steroid\n\n> Never examine the throat.\n\n' +
    '- Viral\n\n  Usually parainfluenza.\n\nAdmit if stridor at rest.\n\n    code\n\n    more\n\nDone.';
  const where = [];
  for (let i = 0; i <= text.length; i += 1) {
    let at = 0;
    liveBlocks(text.slice(0, i)).forEach((block, k) => {
      const start = text.indexOf(block, at);
      for (let c = 0; c < block.length; c += 1) {
        if (where[start + c] === undefined) where[start + c] = k;
        assert.equal(where[start + c], k, `step ${i}, character ${start + c}`);
      }
      at = start + block.length;
    });
  }
});

test('the reveal goes a whole word at a time, catches up within about a second, and shows a word left waiting', async () => {
  assert.equal(nextReveal('Croup is vir', 0, 0, 1000).shown, 'Croup is'.length);
  const big = 'Stridor at rest means moderate croup. '.repeat(80);
  let shown = 0, budget = 0, ms = 0;
  while (shown < big.length && ms < 5000) ({ shown, budget } = nextReveal(big, shown, budget, 16)), ms += 16;
  assert.ok(ms <= 1500, `caught up in ${ms} ms`);
  const frames = [];
  let now = 0;
  const seen = [];
  const reveal = createSteadyReveal((t) => seen.push(t), {
    requestFrame: (fn) => frames.push(fn), cancelFrame: () => { frames.length = 0; }, settings: { ...REVEAL, settleMs: 5 }, initial: 'Croup',
  });
  reveal.update('Croup is a viral illness, causing stri');
  while (frames.length) { now += 16; frames.shift()(now); }
  assert.equal(seen.at(-1), 'Croup is a viral illness, causing');
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(seen.at(-1), 'Croup is a viral illness, causing stri');
  reveal.stop();
});

