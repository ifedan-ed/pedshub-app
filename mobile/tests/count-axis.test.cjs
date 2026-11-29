// The value axis of Statistics' bar charts (src/lib/countAxis.ts, used by
// app/(app)/card-stats.tsx): every label a whole number, on its own line,
// and never two lines with the same label. Found on 2026-11-28: one card due
// drew an axis reading 1, 1, 0; three reviews put "2" on the line at 1.5.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { countAxis } = require('../src/lib/countAxis.ts');

test('an empty chart and a chart of one: lines at 0 and 1 only', () => {
  assert.deepEqual(countAxis(0), { top: 1, ticks: [0, 1] });
  assert.deepEqual(countAxis(1), { top: 1, ticks: [0, 1] });
});

test('an even largest count is the top, its half the middle line', () => {
  assert.deepEqual(countAxis(2), { top: 2, ticks: [0, 1, 2] });
  assert.deepEqual(countAxis(40), { top: 40, ticks: [0, 20, 40] });
});

test('an odd largest count goes up to the next even number', () => {
  assert.deepEqual(countAxis(3), { top: 4, ticks: [0, 2, 4] });
  assert.deepEqual(countAxis(21), { top: 22, ticks: [0, 11, 22] });
});

test('every label is a whole number, distinct, and the top holds the largest bar', () => {
  for (let max = 0; max <= 500; max++) {
    const { top, ticks } = countAxis(max);
    assert.ok(top >= max, `top ${top} below ${max}`);
    assert.equal(ticks.at(-1), top);
    assert.ok(ticks.every(Number.isInteger), `non-integer tick for ${max}`);
    assert.equal(new Set(ticks).size, ticks.length, `repeated tick for ${max}`);
  }
});

test('the stats screen draws its axes from countAxis, not rounded fractions', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/app/(app)/card-stats.tsx'), 'utf8');
  assert.equal((src.match(/countAxis\(/g) || []).length, 2);
  assert.doesNotMatch(src, /Math\.round\(max \* f\)/);
});
