// A jump in an article (Contents, a search's first word) lands on its row
// (app/(app)/article/[ref].tsx). On the 2026-11-28 walkthrough Contents >
// Event Prevention in Long QT stopped two sections short and stayed there:
// the turns that measure and correct the jump were spent waiting for the row
// to be drawn, and the list's retries for a row not drawn yet started no new
// correction. The screen is native, so these hold its wiring; the walk's
// part B photographs the landing on a phone (b28, b28b).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../src/app/(app)/article/[ref].tsx'), 'utf8');

test('a row not drawn yet has its own allowance, not the measuring turns', () => {
  assert.match(src, /const SETTLE_UNDRAWN = 12;/);
  assert.match(src, /if \(undrawn > 1\) \{ goTo\(index\); settleOn\(index, left, undrawn - 1\); \}/);
  assert.match(src, /if \(left > 1\) settleOn\(index, left - 1, undrawn\);/);
});

test('each retry for the row a jump is going to starts the correction again; Listen\'s are left alone', () => {
  assert.match(src, /setTimeout\(\(\) => \{ goTo\(index\); if \(jumping\.current === index\) settle\(index\); \}, 300\);/);
  assert.match(src, /jumping\.current = index \?\? null;/);
  assert.match(src, /jumping\.current = landing;/);
});

test('the reader\'s own scroll ends a jump', () => {
  const stop = src.slice(src.indexOf('const stopSettling'), src.indexOf('useEffect(() => stopSettling'));
  assert.match(stop, /jumping\.current = null;/);
  assert.match(src, /onScrollBeginDrag=\{\(\) => \{ stopSettling\(\);/);
});
