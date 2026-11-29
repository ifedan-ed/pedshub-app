// The session analysis's Study recommendations and the Analysis tab's topics
// come ten to a page with a pager, as on the website (src/lib/paging.ts,
// src/components/Pager.tsx). the owner, 2026-11-28: the website splits the
// session's articles and subjects into pages; the app showed one long scroll.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { PER_PAGE, pageCount, clampPage, pageOf, pageRange } = require('../src/lib/paging.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const rows = (n) => Array.from({ length: n }, (_, i) => i + 1);

test('ten to a page, the website\'s figure on both pages', () => {
  assert.equal(PER_PAGE, 10);
  const session = read('../frontend/src/pages/AnalysisSessionPage.jsx').match(/PER_PAGE = (\d+)/);
  const analysis = read('../frontend/src/pages/AnalysisPage.jsx').match(/FOCUS_PAGE_SIZE = (\d+)/);
  assert.ok(session && analysis, 'the website still names its page sizes');
  assert.equal(Number(session[1]), PER_PAGE);
  assert.equal(Number(analysis[1]), PER_PAGE);
});

test('pages counted: an empty or short list is one page', () => {
  assert.equal(pageCount(0), 1);
  assert.equal(pageCount(1), 1);
  assert.equal(pageCount(10), 1);
  assert.equal(pageCount(11), 2);
  assert.equal(pageCount(34), 4);
});

test('a page\'s rows, the last one short', () => {
  const list = rows(34);
  assert.deepEqual(pageOf(list, 0), rows(10));
  assert.deepEqual(pageOf(list, 1), rows(20).slice(10));
  assert.deepEqual(pageOf(list, 3), [31, 32, 33, 34]);
});

test('a page past the end shows the last page, never an empty one', () => {
  // Another tab's shorter list arriving under page 3 of the last one.
  assert.equal(clampPage(3, 12), 1);
  assert.deepEqual(pageOf(rows(12), 3), [11, 12]);
  assert.equal(clampPage(-1, 12), 0);
  assert.deepEqual(pageOf([], 2), []);
});

test('the count reads as the website\'s "Results 1–10 of 34"', () => {
  assert.deepEqual(pageRange(0, 34), [1, 10]);
  assert.deepEqual(pageRange(3, 34), [31, 34]);
  assert.deepEqual(pageRange(9, 34), [31, 34]);
  assert.deepEqual(pageRange(0, 0), [0, 0]);
  const pager = read('src/components/Pager.tsx');
  assert.match(pager, /`Results \$\{from\}–\$\{to\} of \$\{count\}`/);
  assert.match(pager, /if \(pages <= 1\) return null/, 'no pager under a list that fits one page');
  assert.match(pager, /accessibilityLabel=\{dir === "left" \? "Previous page" : "Next page"\}/);
});

test('the session\'s recommendations are paged, and each tab opens on its first page', () => {
  const screen = read('src/app/(app)/session-analysis/[attemptId].tsx');
  const recs = screen.slice(screen.indexOf('function Recommendations('), screen.indexOf('const useOutcomes'));
  assert.match(recs, /pageOf\(rows, page\)\.map/);
  assert.doesNotMatch(recs, /\brows\.map\(/, 'no list of every row');
  assert.match(recs, /<Pager page=\{page\} count=\{rows\.length\} onPage=\{setPage\}/);
  assert.match(recs, /const pick = \(g: Group\) => \{ setGroup\(g\); setPage\(0\); \}/);
  assert.match(recs, /<Segmented value=\{group\} onChange=\{pick\}/);
});

test('the Analysis tab\'s topics use the same pager, at the right as on the website', () => {
  const screen = read('src/app/(app)/analysis.tsx');
  assert.match(screen, /pageOf\(areas, page\)\.map/);
  assert.match(screen, /<Pager layout="end" page=\{page\} count=\{areas\.length\} onPage=\{setPage\} \/>/);
  assert.doesNotMatch(screen, /const PAGE = /, 'one page size, in lib/paging');
});
