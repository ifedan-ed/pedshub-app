// A typed number box in a browser (src/components/widgets/numberKeys.ts), as
// the site's own <input type="number"> was: the characters it takes, and what
// the up and down arrows do. Each expected value is what Chromium's own
// number box did for the same limits, text and key.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { numberForKey, numberText } = require('../src/components/widgets/numberKeys.ts');

const WEIGHT = { min: 0.4, max: 150, step: 0.1 }; // infusion-rate's Weight in kg
const DOSE = { min: 0.01, max: 2, step: 0.01 };
const ANY = {}; // step="any", no limits: derivative-plotter's x-range, the decay widget's two levels
const press = (limits, text, keys) => keys.map((k) => (text = numberForKey(k, text, limits) ?? text));

describe('numberText', () => {
  // Chromium also refuses a sign in the middle; that text is no number either way.
  test('keeps digits, a point, signs and an exponent; drops letters and spaces', () => {
    assert.equal(numberText('3.5'), '3.5');
    assert.equal(numberText('a1b.5e+2,c-'), '1.5e+2-');
    assert.equal(numberText('x^3 - 2x'), '3-2'); // no number: nothing is set from it
    assert.ok(Number.isNaN(Number(numberText('x^3 - 2x'))));
    assert.equal(numberText('-1.7'), '-1.7');
  });
});

describe('numberForKey, as Chromium steps <input type="number">', () => {
  test('one step at a time on the grid', () => {
    assert.deepEqual(press(WEIGHT, '3.5', ['ArrowUp', 'ArrowUp', 'ArrowDown']), ['3.6', '3.7', '3.6']);
    assert.deepEqual(press(DOSE, '0.1', ['ArrowUp', 'ArrowDown', 'ArrowDown']), ['0.11', '0.1', '0.09']);
  });
  test('between steps: the next one that way', () => {
    assert.equal(numberForKey('ArrowUp', '3.55', WEIGHT), '3.6');
    assert.equal(numberForKey('ArrowDown', '3.55', WEIGHT), '3.5');
  });
  test('an empty box steps from 0, inside the limits', () => {
    assert.equal(numberForKey('ArrowUp', '', WEIGHT), '0.4');
    assert.equal(numberForKey('ArrowDown', '', WEIGHT), '0.4');
    assert.equal(numberForKey('ArrowUp', '', ANY), '1');
    assert.equal(numberForKey('ArrowDown', '', ANY), '-1');
  });
  test('never past an end; past one already, only back toward the range', () => {
    assert.equal(numberForKey('ArrowUp', '150', WEIGHT), null);
    assert.equal(numberForKey('ArrowUp', '2', DOSE), null);
    assert.equal(numberForKey('ArrowUp', '200', WEIGHT), null);
    assert.equal(numberForKey('ArrowDown', '200', WEIGHT), '150');
    assert.equal(numberForKey('ArrowUp', '0.1', WEIGHT), '0.4');
    assert.equal(numberForKey('ArrowDown', '0.1', WEIGHT), null);
  });
  test('step="any": a press is 1, from wherever the value is', () => {
    assert.deepEqual(press(ANY, '3', ['ArrowUp', 'ArrowUp']), ['4', '5']);
    assert.deepEqual(press(ANY, '-1.7', ['ArrowUp', 'ArrowDown', 'ArrowDown']), ['-0.7', '-1.7', '-2.7']);
    assert.equal(numberForKey('ArrowDown', '0.5', ANY), '-0.5');
    assert.equal(numberForKey('ArrowUp', '1e2', ANY), '101');
  });
  test('other keys are not the box\'s', () => {
    for (const key of ['ArrowLeft', 'ArrowRight', 'PageUp', 'Home', 'Enter', 'a']) assert.equal(numberForKey(key, '3', WEIGHT), null);
  });
});
