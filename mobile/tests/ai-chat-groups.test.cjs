// AI Mode's chats drawer groups (src/lib/chatGroups.ts), as the Tools
// assistant and the website group them: Pinned, Today, Yesterday, Previous 3
// days, Previous 7 days, Previous 30 days, then months; whole local days;
// zoneless times read as UTC; search by title; the server's order.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { groupThreads, searchThreads, sortThreads, asTime } = require('../src/lib/chatGroups.ts');

const DAY = 86_400_000;
const now = new Date('2026-09-12T15:00:00').getTime();
const midnight = (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); })();
const daysBack = (n) => new Date(midnight - n * DAY + 9 * 3_600_000).toISOString();
const labels = (rows) => groupThreads(rows, now).map((g) => g.label);
const t = (id, updated_at, extra = {}) => ({ id, title: `Chat ${id}`, updated_at, message_count: 2, ...extra });

test('each age under its own heading, in whole local days', () => {
  assert.deepEqual(labels([t(1, daysBack(0))]), ['Today']);
  assert.deepEqual(labels([t(1, new Date(midnight - 1000).toISOString())]), ['Yesterday']);
  assert.deepEqual(labels([t(1, daysBack(3))]), ['Previous 3 days']);
  assert.deepEqual(labels([t(1, daysBack(7))]), ['Previous 7 days']);
  assert.deepEqual(labels([t(1, daysBack(30))]), ['Previous 30 days']);
  assert.deepEqual(labels([t(1, daysBack(40))]), ['August']);
  assert.deepEqual(labels([t(1, new Date('2025-03-10T09:00:00').toISOString())]), ['March 2025']);
});

test('pinned first, whatever its date; only groups with chats; none dropped', () => {
  const rows = [t(1, daysBack(40)), t(2, daysBack(0), { pinned_at: daysBack(0) }), t(3, daysBack(2)), t(4, null)];
  const groups = groupThreads(rows, now);
  assert.deepEqual(groups.map((g) => g.label), ['Pinned', 'Today', 'Previous 3 days', 'August']);
  assert.deepEqual(groups[1].threads.map((r) => r.id), [4]);
});

test('a zoneless time is the UTC the server meant', () => {
  const zoned = new Date(midnight - 3 * DAY + 9 * 3_600_000).toISOString();
  assert.equal(asTime(zoned.slice(0, -1)), asTime(zoned));
});

test("the server's order: pinned first, the latest pin on top, then the latest used", () => {
  const rows = [t(1, daysBack(0)), t(2, daysBack(5), { pinned_at: daysBack(3) }), t(3, daysBack(9)), t(4, daysBack(1), { pinned_at: daysBack(0) })];
  assert.deepEqual(sortThreads(rows).map((r) => r.id), [4, 2, 1, 3]);
});

test('search by title, any case; everything for none', () => {
  const rows = [{ ...t(1, null), title: 'Croup' }, { ...t(2, null), title: 'Bronchiolitis' }, { ...t(3, null), title: 'Kawasaki' }];
  assert.deepEqual(searchThreads(rows, ' RO ').map((r) => r.id), [1, 2]);
  assert.equal(searchThreads(rows, '').length, 3);
});
