// Keeping what Listen reads in sight (src/lib/listen/follow): the band
// between the screen's head and the player, the quarter-way-down aim, and
// the rules for when the reader's own scrolling stops following and when it
// starts again (the website's useReadAlong.js `band`, `bringIntoView` and
// its 1.5 s). And a wide table's sideways scroll to the cell being said.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { BAND_AIM, BAND_MIN, band, createFollow, inBand, litLineY, RESUME_AFTER_MS, scrollBy } = require('../src/lib/listen/follow.ts');
const { cellScrollLeft } = require('../src/lib/listen/readAlongTable.ts');

describe('the band', () => {
  test('from under the screen\'s head to above the player, never thinner than BAND_MIN', () => {
    assert.deepEqual(band(100, 700), { top: 108, bottom: 684 });
    assert.deepEqual(band(100, 150), { top: 108, bottom: 108 + BAND_MIN });
  });

  test('a lit line outside it is brought a quarter of the way down it', () => {
    const b = band(100, 700);
    assert.equal(inBand(300, 26, b), true);
    assert.equal(inBand(690, 26, b), false);
    assert.equal(inBand(90, 26, b), false);
    const y = 1200;
    const aim = b.top + (b.bottom - b.top) * BAND_AIM;
    assert.equal(scrollBy(y, b), y - aim);
    assert.equal(y - scrollBy(y, b), aim);
  });

  test('the lit line within a tall block: by how far into its text the sentence starts', () => {
    assert.equal(litLineY(200, 400, 0, 26), 200);
    assert.equal(litLineY(200, 400, 0.5, 26), 400);
    // Never past the block's last line.
    assert.equal(litLineY(200, 400, 1, 26), 200 + 400 - 26);
    assert.equal(litLineY(200, 400, NaN, 26), 200);
  });
});

describe('following, stopping and starting again', () => {
  test('following brings the lit text in; the chip never shows while following', () => {
    let now = 0;
    const f = createFollow(() => now);
    assert.deepEqual(f.decide(false), { bring: true, chip: false });
    assert.deepEqual(f.decide(true), { bring: false, chip: false });
  });

  test('the reader\'s own scroll stops it: the chip while the text is out of sight', () => {
    let now = 10_000;
    const f = createFollow(() => now);
    f.touch();
    assert.equal(f.following(), false);
    assert.deepEqual(f.decide(false), { bring: false, chip: true });
    // Back in sight, but just touched: still the reader's, no chip.
    now += RESUME_AFTER_MS - 100;
    assert.deepEqual(f.decide(true), { bring: false, chip: false });
    assert.equal(f.following(), false);
    // In sight and RESUME_AFTER_MS since the last touch: following again.
    now += 200;
    assert.deepEqual(f.decide(true), { bring: false, chip: false });
    assert.equal(f.following(), true);
  });

  test('out of sight never resumes by itself; the chip (or a tap on a sentence) does at once', () => {
    let now = 0;
    const f = createFollow(() => now);
    f.touch();
    now += 60_000;
    assert.deepEqual(f.decide(false), { bring: false, chip: true });
    f.resume();
    assert.deepEqual(f.decide(false), { bring: true, chip: false });
  });
});

describe('a wide table: the cell being said kept in its box', () => {
  const box = { left: 0, right: 300, width: 300 };
  test('in sight: left alone; past either edge: brought in, 12 pt from the edge', () => {
    assert.equal(cellScrollLeft(box, { left: 20, right: 200, width: 180 }, 0), null);
    assert.equal(cellScrollLeft(box, { left: 400, right: 520, width: 120 }, 0), 520 - 300 + 12);
    assert.equal(cellScrollLeft(box, { left: -150, right: -20, width: 130 }, 400), 400 - 150 - 12);
    assert.equal(cellScrollLeft(box, { left: 350, right: 900, width: 550 }, 100), 100 + 350 - 12);
  });
});
