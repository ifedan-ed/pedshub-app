// time-constant-curve parity: the app's own data and maths (src/components/
// widgets/curveReaderMath.ts) run beside the website's real source
// (CurveReaderWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree bit for bit.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, liftArrow, liftSpan, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('CurveReaderWidget.jsx');

const app = require('../src/components/widgets/curveReaderMath.ts');

describe('time-constant-curve: CURVE_PRESETS, SLIDERS and SPAN_TAU match the website', () => {
  test('CURVE_PRESETS: the three presets, in order', () => {
    assert.deepEqual(liftValue(jsxSource, 'CURVE_PRESETS'), app.CURVE_PRESETS);
  });

  test('SLIDERS: C, dP and R, with their ranges and steps', () => {
    assert.deepEqual(liftValue(jsxSource, 'SLIDERS'), app.SLIDERS);
  });

  test('SPAN_TAU is 5', () => {
    assert.equal(liftValue(jsxSource, 'SPAN_TAU'), app.SPAN_TAU);
  });

  test('default preset (Guyton\'s adult lung), starting point at = 1τ, filling, time in τ', () => {
    jsxSource.assertMatch(/const \[values, setValues\] = useState\(CURVE_PRESETS\[0\]\.values\)/);
    assert.equal(Number(jsxSource.match(/const \[at, setAt\] = useState\(([^)]*)\)/)[1]), 1);
    jsxSource.assertMatch(/const \[emptying, setEmptying\] = useState\(false\)/);
    jsxSource.assertMatch(/const \[inSeconds, setInSeconds\] = useState\(false\)/);
  });

  test('the time slider runs 0 to SPAN_TAU, step 0.05', () => {
    jsxSource.assertMatch(/>Time<[\s\S]{0,160}?min="0" max=\{SPAN_TAU\} step="0\.05"/);
  });
});

describe('time-constant-curve: round and curveAt match the website, bit for bit', () => {
  const siteRound = liftArrow(jsxSource, 'round');

  test('round: a handful of values at 0, 1 and 2 decimal places', () => {
    for (const [v, d] of [[1, undefined], [1.005, 2], [0.1234, 3], [-0.5, 0], [12.3456, 1]]) {
      const args = d === undefined ? [v] : [v, d];
      assert.equal(app.round(...args), siteRound(...args), `round(${args.join(', ')})`);
    }
  });

  const siteCurveAt = liftFunction(
    jsxSource,
    'export function curveAt({ C, dP, R, t, emptying = false }) {',
    ['{ C, dP, R, t, emptying = false }']
  );

  test('curveAt: for every preset, filling and emptying, across the 0–5τ span', () => {
    for (const preset of app.CURVE_PRESETS) {
      const { C, dP, R } = preset.values;
      const tau = R * (C / 1000);
      for (let k = 0; k <= 5; k += 0.25) {
        for (const emptying of [false, true]) {
          const t = k * tau;
          assert.deepEqual(
            app.curveAt({ C, dP, R, t, emptying }),
            siteCurveAt({ C, dP, R, t, emptying }),
            `curveAt(${preset.name}, t=${t}, emptying=${emptying})`
          );
        }
      }
    }
  });

  test('the point starts at 1τ: filling reaches 63% there, emptying falls to 37%', () => {
    const { C, dP, R } = app.CURVE_PRESETS[0].values;
    const tau = R * (C / 1000);
    const filling = app.curveAt({ C, dP, R, t: tau, emptying: false });
    const emptying = app.curveAt({ C, dP, R, t: tau, emptying: true });
    assert.ok(Math.abs(filling.share - 0.6321) < 0.001);
    assert.ok(Math.abs(emptying.share - 0.6321) < 0.001);
  });
});

describe('time-constant-curve: tickLabel matches the website, bit for bit', () => {
  // tickLabel is a closure inside the component (over tau and inSeconds),
  // not a top-level const, so it is lifted as the literal line it is
  // written on (tests/liftSource.cjs's liftSpan) rather than with
  // liftArrow — the same idea, for a span liftArrow's single-arrow shape
  // doesn't cover.
  const siteTickLabel = liftSpan(
    jsxSource,
    'const tickLabel = k =>',
    '`${k}τ`)',
    ['k', 'tau', 'inSeconds', 'round', 'SPAN_TAU'],
    'tickLabel(k)'
  );

  test('k=0 is always "0", whether time is shown in τ or in seconds', () => {
    for (const tau of [0.1, 0.4, 2.5]) {
      for (const inSeconds of [false, true]) {
        assert.equal(app.tickLabel(0, tau, inSeconds), siteTickLabel(0, tau, inSeconds, app.round, app.SPAN_TAU));
      }
    }
  });

  test('in τ, every tick is "kτ"; in seconds, it is k × τ, rounded', () => {
    for (const preset of app.CURVE_PRESETS) {
      const { C, R } = preset.values;
      const tau = R * (C / 1000);
      for (let k = 0; k <= 5; k += 1) {
        for (const inSeconds of [false, true]) {
          assert.equal(
            app.tickLabel(k, tau, inSeconds),
            siteTickLabel(k, tau, inSeconds, app.round, app.SPAN_TAU),
            `tickLabel(${k}, ${tau}, ${inSeconds})`
          );
        }
      }
    }
  });
});
