// secant-tangent parity: the app's own data and maths (src/components/
// widgets/secantTangentMath.ts) run beside the website's real source
// (SecantTangentWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, liftArrow, liftSpan, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('SecantTangentWidget.jsx');

const app = require('../src/components/widgets/secantTangentMath.ts');
const { compile, classifyDerivative, PRESET_FUNCTIONS } = require('../src/shared/widgets/calculusModel.js');
const { fmt } = require('../src/shared/widgets/plotHelpers.js');

describe('secant-tangent: DOMAINS, DOMAIN_FLOOR, QUOTIENTS and the h-slider\'s log range match the website', () => {
  test('DOMAINS: one entry per preset, with the same window and a-bounds', () => {
    const site = liftValue(jsxSource, 'DOMAINS');
    assert.deepEqual(site, app.DOMAINS);
    assert.deepEqual(Object.keys(site).sort(), PRESET_FUNCTIONS.map((p) => p.key).sort());
  });

  test('DOMAIN_FLOOR: where a secant would leave the domain', () => {
    const site = liftValue(jsxSource, 'DOMAIN_FLOOR');
    assert.deepEqual(site, app.DOMAIN_FLOOR);
  });

  test('QUOTIENTS: the three difference-quotient choices, in order', () => {
    const site = liftValue(jsxSource, 'QUOTIENTS');
    assert.deepEqual(site, app.QUOTIENTS);
  });

  test('H_MIN_EXP / H_MAX_EXP: h = 10^exponent runs from 0.001 to 1', () => {
    assert.equal(liftValue(jsxSource, 'H_MIN_EXP'), app.H_MIN_EXP);
    assert.equal(liftValue(jsxSource, 'H_MAX_EXP'), app.H_MAX_EXP);
    assert.equal(app.H_MIN_EXP, -3);
    assert.equal(app.H_MAX_EXP, 0);
  });

  test('the a slider steps by 0.05, and the h slider (log-scaled) steps by 0.01', () => {
    jsxSource.assertMatch(/Point a[\s\S]{0,200}?step=\{0\.05\}/);
    jsxSource.assertMatch(/min=\{H_MIN_EXP\} max=\{H_MAX_EXP\} step=\{0\.01\}/);
  });
});

describe('secant-tangent: quotient, ratioText and belowFloor match the website', () => {
  const siteQuotient = liftFunction(jsxSource, 'function quotient(fn, a, h, kind) {', ['fn', 'a', 'h', 'kind']);
  const siteRatioText = liftFunction(jsxSource, 'function ratioText(e1, e2) {', ['e1', 'e2', 'fmt']);
  const siteBelowFloor = liftArrow(jsxSource, 'belowFloor');

  test('quotient: right, left and central, for every preset at several (a, h)', () => {
    for (const preset of PRESET_FUNCTIONS) {
      const { fn } = compile(preset.expr);
      const domain = app.DOMAINS[preset.key];
      for (const a of [domain.aMin, domain.aDefault, (domain.aMin + domain.aMax) / 2]) {
        for (const h of [1, 0.1, 0.01, 0.001]) {
          for (const kind of ['right', 'left', 'central']) {
            const site = siteQuotient(fn, a, h, kind);
            const mine = app.quotient(fn, a, h, kind);
            assert.equal(mine, site, `quotient(${preset.expr}, a=${a}, h=${h}, ${kind})`);
          }
        }
      }
    }
  });

  test('ratioText: a ratio, or the words for an exact or limitless case', () => {
    for (const [e1, e2] of [[0.2, 0.02], [0.02, 0.2], [1e-12, 0.01], [0.01, 1e-14], [NaN, 0.01], [0.01, NaN], [-0.2, -0.02]]) {
      assert.equal(app.ratioText(e1, e2), siteRatioText(e1, e2, fmt), `ratioText(${e1}, ${e2})`);
    }
  });

  test('belowFloor: strict at a pole (1/x), non-strict at a domain edge (√x)', () => {
    for (const [floor, v] of [
      [app.DOMAIN_FLOOR.inv, 0], [app.DOMAIN_FLOOR.inv, -0.001], [app.DOMAIN_FLOOR.inv, 0.001],
      [app.DOMAIN_FLOOR.sqrt, 0], [app.DOMAIN_FLOOR.sqrt, -0.001], [app.DOMAIN_FLOOR.sqrt, 0.001],
      [undefined, 5],
    ]) {
      assert.equal(app.belowFloor(floor, v), siteBelowFloor(floor, v), `belowFloor(${JSON.stringify(floor)}, ${v})`);
    }
  });
});

describe('secant-tangent: the whole derived readout matches the component body, statement for statement', () => {
  // SecantTangentWidget.jsx never wraps these in one function (unlike
  // AreaFunctionWidget's `here`, a single useMemo) — they're a plain run of
  // `const` statements in the component body. liftSpan lifts that exact run
  // (from `const fa = fn(clampedA)` down through the `leftQ` line) and hands
  // back its locals, so this is the website's real derivation, not a
  // second one written to match it.
  const siteDerive = liftSpan(
    jsxSource,
    'const fa = fn(clampedA)',
    "const leftQ = belowFloor(floor, clampedA - h) ? NaN : quotient(fn, clampedA, h, 'left')",
    ['fn', 'dfn', 'd2fn', 'd3fn', 'clampedA', 'h', 'kind', 'presetKey', 'DOMAIN_FLOOR', 'belowFloor', 'quotient', 'classifyDerivative'],
    '{ fa, offDomain, secantSlope, tangent, hasTangent, tangentSlope, farX, nearX, err1, err2, f2, f3, scaled, predicted, rightQ, leftQ }'
  );

  function runSite(presetKey, aFrac, hExp, kind) {
    const preset = PRESET_FUNCTIONS.find((p) => p.key === presetKey);
    const domain = app.DOMAINS[presetKey];
    const { fn, dfn, d2fn, d3fn } = compile(preset.expr);
    const clampedA = domain.aMin + aFrac * (domain.aMax - domain.aMin);
    const h = 10 ** hExp;
    return siteDerive(fn, dfn, d2fn, d3fn, clampedA, h, kind, presetKey, app.DOMAIN_FLOOR, app.belowFloor, app.quotient, classifyDerivative);
  }

  test('matches for every preset, every quotient kind, across the h range', () => {
    let ran = 0;
    for (const preset of PRESET_FUNCTIONS) {
      for (const kind of ['right', 'left', 'central']) {
        for (const aFrac of [0, 0.3, 0.5, 0.8, 1]) {
          for (const hExp of [-3, -2, -1, 0]) {
            const domain = app.DOMAINS[preset.key];
            const { fn, dfn, d2fn, d3fn } = compile(preset.expr);
            const clampedA = domain.aMin + aFrac * (domain.aMax - domain.aMin);
            const h = 10 ** hExp;
            const site = runSite(preset.key, aFrac, hExp, kind);
            const mine = app.deriveSecant(fn, dfn, d2fn, d3fn, clampedA, h, kind, preset.key);
            const label = `${preset.expr}, a-frac=${aFrac}, hExp=${hExp}, ${kind}`;
            for (const key of ['fa', 'offDomain', 'secantSlope', 'hasTangent', 'tangentSlope', 'farX', 'nearX', 'err1', 'err2', 'f2', 'f3', 'scaled', 'predicted', 'rightQ', 'leftQ']) {
              assert.equal(mine[key], site[key], `${label}: ${key}`);
            }
            assert.deepEqual(mine.tangent, site.tangent, `${label}: tangent`);
            ran += 1;
          }
        }
      }
    }
    assert.ok(ran >= PRESET_FUNCTIONS.length * 3, `too few scenarios ran (${ran})`);
  });

  test('|x| at a = 0: the right and left quotients never meet, whatever h is', () => {
    const { fn } = compile('abs(x)');
    for (const hExp of [-3, -2, -1, 0]) {
      const h = 10 ** hExp;
      assert.equal(app.quotient(fn, 0, h, 'right'), 1);
      assert.equal(app.quotient(fn, 0, h, 'left'), -1);
    }
  });
});
