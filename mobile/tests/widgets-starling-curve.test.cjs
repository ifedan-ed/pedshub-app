// starling-curve parity: the app's own data and maths (src/components/
// widgets/starlingCurveMath.ts) run beside the website's real source
// (StarlingCurveWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree bit for bit.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('StarlingCurveWidget.jsx');

const app = require('../src/components/widgets/starlingCurveMath.ts');

describe('starling-curve: fixed numbers and HEARTS match the website', () => {
  test('RESTING_NEED, CONGESTION_AT, P_MAX, CI_MAX_AXIS', () => {
    assert.equal(liftValue(jsxSource, 'RESTING_NEED'), app.RESTING_NEED);
    assert.equal(liftValue(jsxSource, 'CONGESTION_AT'), app.CONGESTION_AT);
    assert.equal(liftValue(jsxSource, 'P_MAX'), app.P_MAX);
    assert.equal(liftValue(jsxSource, 'CI_MAX_AXIS'), app.CI_MAX_AXIS);
  });

  test('HEARTS: the four presets, in order', () => {
    assert.deepEqual(liftValue(jsxSource, 'HEARTS'), app.HEARTS);
  });

  test('STATUS_TEXT: the three status sentences', () => {
    assert.deepEqual(liftValue(jsxSource, 'STATUS_TEXT'), app.STATUS_TEXT);
  });

  test('slider: filling pressure 2 to P_MAX, step 1; default heart index 1 (Failing), default P 12', () => {
    jsxSource.assertMatch(/Filling pressure[\s\S]{0,120}?min="2" max=\{P_MAX\} step="1"/);
    assert.equal(Number(jsxSource.match(/const \[heartIndex, setHeartIndex\] = useState\(([^)]*)\)/)[1]), 1);
    assert.equal(Number(jsxSource.match(/const \[P, setP\] = useState\(([^)]*)\)/)[1]), 12);
  });

  test('y ticks 0 to 7, x ticks every 5 mm Hg to P_MAX', () => {
    jsxSource.assertMatch(/\[0, 1, 2, 3, 4, 5, 6, 7\]\.map/);
    jsxSource.assertMatch(/\[0, 5, 10, 15, 20, 25, 30\]\.map/);
  });
});

describe('starling-curve: cardiacIndex, pressureForNeed and status match the website, bit for bit', () => {
  const siteCardiacIndex = liftFunction(jsxSource, 'export function cardiacIndex({ CImax, P0 }, P) {', ['{ CImax, P0 }', 'P']);
  const sitePressureForNeed = liftFunction(
    jsxSource, 'export function pressureForNeed({ CImax, P0 }, need = RESTING_NEED) {', ['{ CImax, P0 }', 'need']
  );
  const siteStatusRaw = liftFunction(jsxSource, 'export function status(heart, P) {', ['heart', 'P', 'cardiacIndex', 'RESTING_NEED', 'CONGESTION_AT']);
  const siteStatus = (heart, P) => siteStatusRaw(heart, P, siteCardiacIndex, app.RESTING_NEED, app.CONGESTION_AT);

  test('cardiacIndex: every heart, across the filling-pressure range', () => {
    for (const heart of app.HEARTS) {
      for (let P = 0; P <= app.P_MAX; P += 1) {
        assert.equal(app.cardiacIndex(heart, P), siteCardiacIndex(heart, P), `cardiacIndex(${heart.name}, ${P})`);
      }
    }
  });

  test('pressureForNeed: every heart, with the default need and a couple of others', () => {
    for (const heart of app.HEARTS) {
      assert.equal(app.pressureForNeed(heart), sitePressureForNeed(heart, app.RESTING_NEED), `pressureForNeed(${heart.name})`);
      for (const need of [2, 3.5, 5]) {
        assert.equal(app.pressureForNeed(heart, need), sitePressureForNeed(heart, need), `pressureForNeed(${heart.name}, ${need})`);
      }
    }
  });

  test('pressureForNeed is null whenever the heart can never reach the need', () => {
    assert.equal(app.pressureForNeed({ name: 'weak', CImax: 3, P0: 8 }, 3.5), null);
  });

  test('status: every heart, across the filling-pressure range', () => {
    for (const heart of app.HEARTS) {
      for (let P = 0; P <= app.P_MAX; P += 1) {
        assert.equal(app.status(heart, P), siteStatus(heart, P), `status(${heart.name}, ${P})`);
      }
    }
  });

  test('the Failing heart at P=12 (the widget\'s default) is below the resting need', () => {
    assert.equal(app.status(app.HEARTS[1], 12), 'below');
  });
});
