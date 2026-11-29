// RangeSlider's thumb and press, on iOS, Android and the website alike
// (src/components/widgets/sliderGeometry.ts): the thumb stays inside its own
// control at either end of the range, and a press on the thumb keeps its
// value until the finger moves. And plotWidthOn: in a browser a plot is never
// wider than its box; on the phone never under 260, as it always was.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  THUMB_RADIUS, THUMB_INSET, thumbFraction, travelFor, thumbCentre, grabOffset, valueAtX,
} = require('../src/components/widgets/sliderGeometry.ts');
const { plotWidthOn, PHONE_MIN_PLOT_WIDTH } = require('../src/components/widgets/plotWidth.ts');

// Taylor's "Evaluate at x" on a 390-pt phone: -3..3 by 0.05 on a 147-pt track.
const X = { min: -3, max: 3, step: 0.05, width: 147 };
const centreOf = (v, s = X) => thumbCentre(v, s.min, s.max, s.width);

describe('the thumb stays inside its control', () => {
  test('the inset is the thumb’s radius, on every platform', () => {
    assert.equal(THUMB_RADIUS, 10);
    assert.equal(THUMB_INSET, THUMB_RADIUS);
  });

  test('at either end the thumb’s edge is the control’s edge, never past it (8-pt gap to the next control)', () => {
    for (const width of [138, 147, 150, 228, 400]) {
      const s = { ...X, width };
      assert.equal(centreOf(s.min, s) - THUMB_RADIUS, 0);
      assert.equal(centreOf(s.max, s) + THUMB_RADIUS, width);
      // A value past either end (a preset out of range) is drawn at the end.
      assert.equal(centreOf(-9, s), centreOf(s.min, s));
      assert.equal(centreOf(9, s), centreOf(s.max, s));
    }
  });

  test('in between, the centre travels the track less a radius at each end', () => {
    assert.equal(travelFor(147), 127);
    assert.equal(centreOf(0), 10 + 127 / 2);
    assert.equal(thumbFraction(1.5, -3, 3), 0.75);
    assert.equal(thumbFraction(4, 4, 4), 0); // an empty range: at the start, no NaN
    assert.equal(travelFor(12), 0); // narrower than a thumb: no travel, never negative
  });
});

describe('a press on the thumb keeps its value', () => {
  test('anywhere on the thumb: the value does not change before the finger moves', () => {
    const c = centreOf(1.5);
    for (const off of [-10, -6, -2, 0, 2, 6, 10]) {
      const grab = grabOffset(c + off, 1.5, X.min, X.max, X.width);
      assert.equal(grab, off);
      assert.equal(valueAtX(c + off, grab, X.min, X.max, X.step, X.width), 1.5);
    }
  });

  test('the old way (no grab offset) a press 6 pt right of centre jumped 1.50 → 1.80', () => {
    const c = centreOf(1.5);
    assert.equal(valueAtX(c + 6, 0, X.min, X.max, X.step, X.width), 1.8);
  });

  test('then the thumb moves by as much as the finger moves', () => {
    const c = centreOf(1.5);
    const grab = grabOffset(c + 6, 1.5, X.min, X.max, X.width);
    const ptPerStep = travelFor(X.width) / ((X.max - X.min) / X.step); // 1.058 pt
    assert.equal(valueAtX(c + 6 + 3 * ptPerStep, grab, X.min, X.max, X.step, X.width), 1.65);
    assert.equal(valueAtX(c + 6 - 10 * ptPerStep, grab, X.min, X.max, X.step, X.width), 1);
    // Dragged far past either end: the end, never beyond.
    assert.equal(valueAtX(-50, grab, X.min, X.max, X.step, X.width), -3);
    assert.equal(valueAtX(500, grab, X.min, X.max, X.step, X.width), 3);
  });

  test('a press on the bare track still jumps there', () => {
    assert.equal(grabOffset(centreOf(1.5) - 11, 1.5, X.min, X.max, X.width), 0);
    assert.equal(grabOffset(X.width, -3, X.min, X.max, X.width), 0);
    assert.equal(valueAtX(THUMB_INSET, 0, X.min, X.max, X.step, X.width), -3);
    assert.equal(valueAtX(X.width - THUMB_INSET, 0, X.min, X.max, X.step, X.width), 3);
    assert.equal(valueAtX(centreOf(0), 0, X.min, X.max, X.step, X.width), 0);
  });

  test('on a stepped slider (Order n, 1..6) a press on the thumb keeps the order', () => {
    const s = { min: 1, max: 6, step: 1, width: 150 };
    const c = thumbCentre(1, s.min, s.max, s.width);
    const grab = grabOffset(c + 9, 1, s.min, s.max, s.width);
    assert.equal(valueAtX(c + 9, grab, s.min, s.max, s.step, s.width), 1);
  });

  test('before the track is measured, a press sets nothing', () => {
    assert.equal(valueAtX(30, 0, X.min, X.max, X.step, 0), null);
  });
});

describe('plotWidthOn', () => {
  test('in a browser, the box’s own width, however narrow', () => {
    // 320-px window: an article's card content is 258 wide; a result
    // explanation's 226.
    assert.equal(plotWidthOn(258, true), 258);
    assert.equal(plotWidthOn(226, true), 226);
    assert.equal(plotWidthOn(359, true), 359);
    assert.equal(plotWidthOn(880, true), 880);
  });

  test('on iOS and Android never under 260, as before', () => {
    assert.equal(PHONE_MIN_PLOT_WIDTH, 260);
    assert.equal(plotWidthOn(258, false), 260);
    assert.equal(plotWidthOn(226, false), 260);
    assert.equal(plotWidthOn(359, false), 359);
  });
});

describe('valueAtX: the browser\'s grid on the web, the phone\'s own grid on the phone', () => {
  // A range that does not start on a step: 0.3 to 2 by 0.5, 220-pt track.
  const s = { min: 0.3, max: 2, step: 0.5, width: 220 };
  const at = (v) => THUMB_INSET + ((v - s.min) / (s.max - s.min)) * travelFor(s.width);
  const set = (v, web) => valueAtX(at(v), 0, s.min, s.max, s.step, s.width, web);
  test('the phone (the default) keeps its old stops: multiples of the step from 0', () => {
    assert.deepEqual([0.31, 0.9, 1.4, 2].map((v) => set(v)), [0.5, 1, 1.5, 2]);
    assert.deepEqual([0.31, 0.9, 1.4, 2].map((v) => set(v, false)), [0.5, 1, 1.5, 2]);
  });
  test('a browser stops where <input type="range"> does: steps from min, never past max', () => {
    assert.deepEqual([0.31, 0.9, 1.4, 2].map((v) => set(v, true)), [0.3, 0.8, 1.3, 1.8]);
  });
  test('on a range that starts on a step the two agree', () => {
    const c = centreOf(1.5);
    assert.equal(valueAtX(c + 3, 0, X.min, X.max, X.step, X.width, true), valueAtX(c + 3, 0, X.min, X.max, X.step, X.width, false));
  });
});
