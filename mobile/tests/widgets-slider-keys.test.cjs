// RangeSlider's keys, as the website (react-native-web) uses them: the same
// steps as a browser's own <input type="range">, and the same snapping to the
// slider's grid as a drag (src/components/widgets/sliderKeys.ts).
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { snapToPhoneStep, snapToStep, valueForKey } = require('../src/components/widgets/sliderKeys.ts');

describe('valueForKey', () => {
  test('an arrow moves one step; right and up raise it, left and down lower it', () => {
    assert.equal(valueForKey('ArrowRight', 1, 1, 6, 1), 2);
    assert.equal(valueForKey('ArrowUp', 1, 1, 6, 1), 2);
    assert.equal(valueForKey('ArrowLeft', 3, 1, 6, 1), 2);
    assert.equal(valueForKey('ArrowDown', 3, 1, 6, 1), 2);
  });

  test('never past either end', () => {
    assert.equal(valueForKey('ArrowRight', 6, 1, 6, 1), 6);
    assert.equal(valueForKey('ArrowLeft', 1, 1, 6, 1), 1);
    assert.equal(valueForKey('PageUp', 5.9, -3, 6, 0.05), 6);
  });

  test('Page Up / Page Down move a tenth of the range, on the grid; at least one step', () => {
    assert.equal(valueForKey('PageUp', 0, -2, 2, 0.01), 0.4);
    assert.equal(valueForKey('PageDown', 1.5, -3, 3, 0.05), 0.9);
    assert.equal(valueForKey('PageUp', 1, 1, 6, 1), 2); // a tenth of 1..6 is 0.5: one step
  });

  test('Home and End go to the ends', () => {
    assert.equal(valueForKey('Home', 0.37, -2, 2, 0.01), -2);
    assert.equal(valueForKey('End', 0.37, -2, 2, 0.01), 2);
  });

  test('no float noise in what the output shows', () => {
    let v = 1.5;
    for (let i = 0; i < 28; i += 1) v = valueForKey('ArrowLeft', v, -3, 3, 0.05);
    assert.equal(v, 0.1);
    assert.equal(valueForKey('ArrowRight', 0.3, 0, 1, 0.1), 0.4);
  });

  test('any other key is not the slider’s', () => {
    for (const key of ['Tab', 'Enter', ' ', 'a', '']) assert.equal(valueForKey(key, 1, 1, 6, 1), null);
  });
});

describe('snapToStep (what a drag does with a raw position)', () => {
  test('rounds to the grid, inside the ends', () => {
    assert.equal(snapToStep(0.937, 0.55, 1.6, 0.01), 0.94);
    assert.equal(snapToStep(-9, -3, 3, 0.05), -3);
    assert.equal(snapToStep(3.04, -3, 3, 0.05), 3);
  });

  test('counts its steps from the slider\'s minimum, as <input type="range"> does', () => {
    // A range that does not start on a multiple of its step: 0.3 to 2, step 0.5.
    assert.equal(snapToStep(0.9, 0.3, 2, 0.5), 0.8);
    assert.equal(snapToStep(1.05, 0.3, 2, 0.5), 1.3); // a tie goes up, as in a browser
    assert.equal(valueForKey('ArrowRight', 0.3, 0.3, 2, 0.5), 0.8);
    // max (2) is off the grid: the last step below it.
    assert.equal(snapToStep(2, 0.3, 2, 0.5), 1.8);
    assert.equal(valueForKey('End', 0.3, 0.3, 2, 0.5), 1.8);
    assert.equal(valueForKey('ArrowRight', 1.8, 0.3, 2, 0.5), 1.8);
    // A typed x-range of -1.7 to 3.3 with the point slider's step 0.05.
    assert.equal(snapToStep(0.012, -1.7, 3.3, 0.05), 0);
    assert.equal(valueForKey('ArrowRight', -1.7, -1.7, 3.3, 0.05), -1.65);
    // A step wider than the range: only min.
    assert.equal(snapToStep(5, 1, 1.5, 1), 1);
  });
});

describe('a key steps from the value a browser\'s slider shows, not the raw one', () => {
  // A browser's <input type="range"> puts its value on its grid and inside
  // its ends first, and its keys step from there.
  const press = (keys, v, min, max, step) => keys.map((k) => (v = valueForKey(k, v, min, max, step)));

  test('time-constants: the "slower rate" preset sets 8 on the 10-80 Rate slider; a key gives 11, then 12', () => {
    assert.deepEqual(press(['ArrowRight', 'ArrowRight'], 8, 10, 80, 1), [11, 12]);
    assert.equal(valueForKey('ArrowLeft', 8, 10, 80, 1), 10);
  });

  test('derivative-plotter-second: x = 1 is off the grid (-2.5 by 0.008), shown as 1.004; Page Up steps from there', () => {
    assert.equal(snapToStep(1, -2.5, 2.5, 0.008), 1.004);
    assert.deepEqual(
      press(['PageUp', 'PageUp', 'PageDown', 'ArrowRight'], 1, -2.5, 2.5, 0.008),
      [1.508, 2.012, 1.516, 1.524],
    );
  });

  test('on the grid already, nothing changes', () => {
    assert.equal(valueForKey('ArrowRight', 20, 10, 80, 1), 21);
    assert.equal(valueForKey('PageUp', 0, -2, 2, 0.01), 0.4);
  });
});

describe('snapToPhoneStep (a drag on iOS and Android, unchanged)', () => {
  test('steps counted from 0, then kept inside the ends', () => {
    assert.equal(snapToPhoneStep(0.9, 0.3, 2, 0.5), 1);
    assert.equal(snapToPhoneStep(2, 0.3, 2, 0.5), 2);
    assert.equal(snapToPhoneStep(0.012, -1.7, 3.3, 0.05), 0);
    assert.equal(snapToPhoneStep(-1.69, -1.7, 3.3, 0.05), -1.7);
  });

  test('on a range that starts on a step it is the browser\'s grid', () => {
    for (const v of [-3, -2.97, -0.026, 0, 0.937, 1.5, 2.999, 3]) {
      assert.equal(snapToPhoneStep(v, -3, 3, 0.05), snapToStep(v, -3, 3, 0.05));
    }
  });
});

