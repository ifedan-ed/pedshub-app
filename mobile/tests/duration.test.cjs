// Times on the analysis screens (src/lib/duration.ts) and the End Block
// dialog's line (src/lib/endBlock.ts). Found on the 2026-11-28 walkthrough:
// a seven-second exam showed "7s" a question but "0m" in all; the formatters
// split before rounding (59.6 s read "60s", 3599 s "60m"); a one-question
// exam's End Block said "All 1 questions are answered."
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { questionTime, totalTime } = require('../src/lib/duration.ts');
const { allAnswered } = require('../src/lib/endBlock.ts');

test('a question\'s time: seconds, then minutes and seconds, rounded first', () => {
  assert.equal(questionTime(7), '7s');
  assert.equal(questionTime(59.6), '1m 00s');
  assert.equal(questionTime(65), '1m 05s');
  assert.equal(questionTime(119.6), '2m 00s');
});

test('a total under a minute is in seconds, not "0m"', () => {
  assert.equal(totalTime(7), '7s');
  assert.equal(totalTime(0), '0s');
  assert.equal(totalTime(59.4), '59s');
});

test('a total in minutes, then hours, never "60m"', () => {
  assert.equal(totalTime(59.6), '1m');
  assert.equal(totalTime(1560), '26m');
  assert.equal(totalTime(3599), '1h 00m');
  assert.equal(totalTime(3900), '1h 05m');
  assert.equal(totalTime(7190), '2h 00m');
});

test('no minute or second field ever reads 60', () => {
  for (let s = 0; s < 4 * 3600; s += 0.7) {
    assert.doesNotMatch(questionTime(s), /\b60s/);
    assert.doesNotMatch(totalTime(s), /\b60[ms]/);
  }
});

test('End Block: the count agrees with its noun', () => {
  assert.equal(allAnswered(1), 'The question is answered.');
  assert.equal(allAnswered(12), 'All 12 questions are answered.');
});

test('the screens use the shared formatters, not copies of their own', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  for (const p of ['src/app/(app)/analysis.tsx', 'src/app/(app)/session-analysis/[attemptId].tsx']) {
    const src = read(p);
    assert.match(src, /from "@\/lib\/duration"/, p);
    assert.doesNotMatch(src, /% 3600\) \/ 60/, p);
  }
  assert.match(read('src/app/(app)/session/[quizId].tsx'), /\{allAnswered\(questions\.length\)\}/);
});

const { countOf } = require('../src/lib/plural.ts');

test('a count agrees with its noun: "1 question", "12 questions", "2,746 questions"', () => {
  assert.equal(countOf(1, 'question'), '1 question');
  assert.equal(countOf(12, 'question'), '12 questions');
  assert.equal(countOf(0, 'block'), '0 blocks');
  assert.equal(countOf(2746, 'question'), '2,746 questions');
});

test('the session list and the plans count with countOf', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  assert.match(read('src/app/(app)/(tabs)/study.tsx'), /\{countOf\(s\.questions_count, "question"\)\}/);
  const plans = read('src/app/(app)/(tabs)/plans.tsx');
  assert.match(plans, /\{countOf\(p\.block_count, "block"\)\} · \{countOf\(p\.question_count, "question"\)\}/);
});
