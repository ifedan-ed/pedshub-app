// Home's progress tiles explain themselves (src/components/StatInfo.tsx,
// src/lib/statInfo.ts): every figure under "Your progress" carries an ⓘ
// with its own line, and each line is short enough to read in the sheet.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { STAT_INFO } = require('../src/lib/statInfo.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('each line is one or two short sentences', () => {
  for (const [key, line] of Object.entries(STAT_INFO)) {
    const sentences = line.split(/(?<=[.!?])\s+/).filter(Boolean);
    assert.ok(sentences.length >= 1 && sentences.length <= 2, key);
    assert.ok(line.length < 240, key);
  }
});

test('says what the owner asked of the three Home figures', () => {
  assert.match(STAT_INFO.answeredCorrectly, /got right at least once/);
  assert.match(STAT_INFO.answeredCorrectly, /left blank count as not right/);
  assert.match(STAT_INFO.averageSession, /each session counting the same/);
  assert.match(STAT_INFO.bankSeen, /out of all the questions in that bank/);
});

test('says what each Home figure leaves out, as the server counts it', () => {
  // history.go Dashboard: seen is of the same bank as bank_total, repeats out;
  // a sitting with nothing answered is not in the average.
  assert.match(STAT_INFO.bankSeen, /this study objective’s bank/);
  assert.match(STAT_INFO.bankSeen, /Repeat sessions are left out/);
  assert.match(STAT_INFO.answeredCorrectly, /repeat sessions left out/);
  assert.match(STAT_INFO.averageSession, /Sessions with nothing answered and repeat sessions are left out/);
});

test('every progress tile on Home has its ⓘ, and no written note beside it', () => {
  const home = read('src/app/(app)/(tabs)/index.tsx');
  const tiles = [...home.matchAll(/<Stat value=\{[^}]+\}\s+label="([^"]+)"\s+info=\{STAT_INFO\.(\w+)\}/g)];
  assert.deepEqual(tiles.map((m) => [m[1], m[2]]), [
    ['of the bank seen', 'bankSeen'],
    ['answered correctly', 'answeredCorrectly'],
    ['average session', 'averageSession'],
  ]);
  // The tile draws the ⓘ, nothing else: the explanation is in the sheet only.
  const stat = home.slice(home.indexOf('function Stat('), home.indexOf('export default function Home'));
  assert.match(stat, /<StatInfo label=\{label\} text=\{info\} \/>/);
  assert.doesNotMatch(stat, /\{info\}<\/Text>/);
});

test('the ⓘ is a named button that opens the app’s sheet', () => {
  const src = read('src/components/StatInfo.tsx');
  assert.match(src, /accessibilityRole="button"/);
  assert.match(src, /accessibilityLabel=\{`About \$\{label\}`\}/);
  assert.match(src, /<Sheet open=\{open\}/);
  assert.match(src, /hitSlop=\{12\}/);
});
