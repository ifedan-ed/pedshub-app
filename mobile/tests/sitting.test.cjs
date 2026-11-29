// The study sitting (src/lib/sitting.ts), through the scenarios the
// website's own study page is tested on (FlashcardStudyPage.test.jsx).
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/lib/sitting.ts');

const LABELS = { 1: '1m', 2: '6m', 3: '10m', 4: '16d' };
const card = (id, extra = {}) => ({ id, card_type: 'basic', front: `Card ${id}`, back: `Back ${id}`, deck: { id: 3, title: 'Deck' }, labels: LABELS, state: 'review', question_image: null, answer_image: null, ...extra });
const QUEUE = { learning: [], review: [card(11, { intervals: { 1: 10 / 1440, 2: 8, 3: 12, 4: 30 } })], new: [card(12, { state: 'new' }), card(13, { state: 'new' })] };
const NOW = Date.parse('2026-10-04T20:00:00Z');
const counts = (s) => [s.counts.new, s.counts.learning, s.counts.review];

test('a fresh sitting: learning due now first, then reviews, then new; later learning waits', () => {
  const s = S.fromQueue({ ...QUEUE, learning: [card(9, { due_at: new Date(NOW + 3600e3).toISOString() }), card(10, { due_at: new Date(NOW - 1000).toISOString() })] }, NOW);
  assert.deepEqual(s.main.map((c) => c.id), [10, 11, 12, 13]);
  assert.deepEqual(s.waiting.map((w) => w.card.id), [9]);
  assert.deepEqual(counts(s), [2, 2, 1]);
  assert.equal(S.current(s, NOW).id, 10);
  // Once its hour is up, the waiting card comes before the rest.
  assert.equal(S.current(s, NOW + 3600e3).id, 9);
});

test('a card answered Again comes back inside the sitting, counted as learning', () => {
  let s = S.fromQueue(QUEUE, NOW);
  const first = S.current(s, NOW);
  s = S.rate(s, first, 1, 'p1', NOW);
  // Its button said ten minutes: back at once inside the learn-ahead window once the rest are done.
  assert.deepEqual(counts(s), [2, 1, 0]);
  assert.equal(S.current(s, NOW).id, 12);
  s = S.rate(s, S.current(s, NOW), 3, 'p2', NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p3', NOW);
  assert.equal(S.current(s, NOW).id, 11, 'learn-ahead shows it again before its ten minutes are up');
  assert.equal(S.current(s, NOW).labels['1'], '1m');
});

test('the server\'s answer replaces the guess: its time and its buttons', () => {
  let s = S.fromQueue({ ...QUEUE, new: [] }, NOW);
  s = S.rate(s, S.current(s, NOW), 1, 'p1', NOW);
  const labels = { 1: '5m', 2: '8m', 3: '1d', 4: '4d' };
  const { sitting, leech } = S.settle(s, 'p1', { state: 'relearning', again_today: true, due_at: new Date(NOW + 5 * 60000).toISOString(), labels }, S.current(s, NOW)?.id ?? null);
  assert.equal(leech, false);
  assert.equal(S.current(sitting, NOW).labels['3'], '1d');
  assert.deepEqual(counts(sitting), [0, 1, 0]);
  assert.equal(sitting.waiting[0].at, NOW + 5 * 60000);
});

test('a guess of "done for today" put right when the server brings it back', () => {
  let s = S.fromQueue(QUEUE, NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p1', NOW); // twelve days: gone
  assert.deepEqual(counts(s), [2, 0, 0]);
  const { sitting } = S.settle(s, 'p1', { again_today: true, due_at: new Date(NOW + 60000).toISOString() }, S.current(s, NOW).id);
  assert.deepEqual(counts(sitting), [2, 1, 0]);
  assert.deepEqual(sitting.waiting.map((w) => w.card.id), [11]);
});

test('a leech suspended by the save is taken out, and the count says so', () => {
  let s = S.fromQueue({ ...QUEUE, new: [] }, NOW);
  s = S.rate(s, S.current(s, NOW), 1, 'p1', NOW);
  assert.deepEqual(counts(s), [0, 1, 0]);
  const { sitting, leech } = S.settle(s, 'p1', { again_today: true, is_leech: true, suspended: true, due_at: new Date(NOW + 60000).toISOString() }, 11);
  assert.equal(leech, true);
  assert.deepEqual(counts(sitting), [0, 0, 0]);
  assert.equal(S.current(sitting, NOW), null);
});

test('undo takes back the last press, one at a time, counts included', () => {
  let s = S.fromQueue(QUEUE, NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p1', NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p2', NOW);
  assert.equal(S.current(s, NOW).id, 13);
  s = S.undone(s);
  assert.equal(S.current(s, NOW).id, 12);
  s = S.undone(s);
  assert.equal(S.current(s, NOW).id, 11);
  assert.deepEqual(counts(s), [2, 0, 1]);
  assert.equal(s.done, 0);
  assert.equal(s.trail.length, 0);
});

test('a save landing after its press was undone changes nothing', () => {
  let s = S.fromQueue(QUEUE, NOW);
  s = S.rate(s, S.current(s, NOW), 1, 'p1', NOW);
  s = S.undone(s);
  const { sitting } = S.settle(s, 'p1', { again_today: true, due_at: new Date(NOW).toISOString() }, 11);
  assert.equal(sitting, s);
});

test('an undo step taken after a save carries the corrected sitting', () => {
  let s = S.fromQueue(QUEUE, NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p1', NOW);
  s = S.rate(s, S.current(s, NOW), 3, 'p2', NOW);
  // The first save says card 11 comes back after all.
  s = S.settle(s, 'p1', { again_today: true, due_at: new Date(NOW + 60000).toISOString() }, S.current(s, NOW).id).sitting;
  s = S.undone(s); // undo p2: 11 must still be waiting, as corrected
  assert.deepEqual(s.waiting.map((w) => w.card.id), [11]);
  assert.deepEqual(counts(s), [2, 1, 0]);
});

test('bury or suspend takes the card out of the sitting', () => {
  let s = S.fromQueue(QUEUE, NOW);
  s = S.flagged(s, S.current(s, NOW));
  assert.deepEqual(s.main.map((c) => c.id), [12, 13]);
  assert.deepEqual(counts(s), [2, 0, 0]);
});

test('custom study records nothing: Again goes to the back of the run, Got it is done', () => {
  let s = S.fromCustom({ cards: [card(1, { state: 'new' }), card(2), card(3)] });
  assert.deepEqual(counts(s), [1, 0, 2]);
  s = S.rateCustom(s, S.current(s, NOW), 1);
  assert.deepEqual(s.main.map((c) => c.id), [2, 3, 1]);
  assert.equal(s.done, 0);
  s = S.rateCustom(s, S.current(s, NOW), 3);
  assert.deepEqual(s.main.map((c) => c.id), [3, 1]);
  assert.equal(s.done, 1);
  s = S.undone(s);
  assert.deepEqual(s.main.map((c) => c.id), [2, 3, 1]);
});

test('nothing left: the next learning card\'s time, and the words for it', () => {
  let s = S.fromQueue({ learning: [card(5, { due_at: new Date(NOW + 45 * 60000).toISOString() })], review: [], new: [] }, NOW);
  assert.equal(S.current(s, NOW), null);
  assert.equal(S.nextWaiting(s), NOW + 45 * 60000);
  assert.equal(S.until(S.nextWaiting(s), NOW), '45 minutes');
  assert.equal(S.until(NOW + 3 * 3600e3, NOW), '3 hours');
  assert.equal(S.until(NOW + 20e3, NOW), '1 minute');
});
