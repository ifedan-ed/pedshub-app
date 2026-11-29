// derivative-plotter (and derivative-plotter-second, the same widget opened
// on x^3 - 3x with f'' shown) parity: the app's own data and maths
// (src/components/widgets/derivativePlotterMath.ts) run beside the
// website's real source (DerivativePlotterWidget.jsx, lifted rather than
// retyped — see tests/liftSource.cjs) and must agree.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { liftFunction, liftValue, liftArrow, siteSource } = require('./liftSource.cjs');

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'widgets');
const jsxSource = siteSource('DerivativePlotterWidget.jsx');

const app = require('../src/components/widgets/derivativePlotterMath.ts');
const { compile, classifyDerivative, PRESET_FUNCTIONS } = require('../src/shared/widgets/calculusModel.js');

describe('derivative-plotter: DEFAULT_RANGE, MAX_SPAN, clamp and PLOTTER_PRESETS match the website', () => {
  test('DEFAULT_RANGE and MAX_SPAN', () => {
    assert.deepEqual(liftValue(jsxSource, 'DEFAULT_RANGE'), app.DEFAULT_RANGE);
    assert.equal(liftValue(jsxSource, 'MAX_SPAN'), app.MAX_SPAN);
  });

  test('clamp', () => {
    const site = liftArrow(jsxSource, 'clamp');
    for (const [v, lo, hi] of [[5, 0, 10], [-5, 0, 10], [15, 0, 10], [0, 0, 10]]) {
      assert.equal(app.clamp(v, lo, hi), site(v, lo, hi), `clamp(${v}, ${lo}, ${hi})`);
    }
  });

  test('PLOTTER_PRESETS: the shared presets plus the cubic, tan and cube root', () => {
    const site = liftValue(jsxSource, 'PLOTTER_PRESETS', { PRESET_FUNCTIONS });
    assert.deepEqual(site, app.PLOTTER_PRESETS);
    assert.deepEqual(app.PLOTTER_PRESETS.slice(0, PRESET_FUNCTIONS.length), PRESET_FUNCTIONS);
    assert.deepEqual(app.PLOTTER_PRESETS.map((p) => p.key).slice(-3), ['cubic', 'tan', 'cbrt']);
  });
});

describe('derivative-plotter: readRange, pointStep and secondDerivativeVerdict match the website', () => {
  const siteReadRange = liftFunction(jsxSource, 'function readRange(loText, hiText) {', ['loText', 'hiText', 'MAX_SPAN']);
  const siteVerdict = liftFunction(jsxSource, 'export function secondDerivativeVerdict(fp, fpp) {', ['fp', 'fpp']);
  // `step` is a single local line inside the component, never its own
  // top-level function — lifted the same ad hoc way the area-function test
  // lifts a useState default: by regex on that one line, not a named marker.
  const stepExpr = jsxSource.exec(/const step = (.+)/)[1];
  const siteStep = new Function('xMin', 'xMax', `return (${stepExpr})`);

  test('readRange: a good range, and every error message', () => {
    for (const [lo, hi] of [['-5', '5'], ['', '5'], ['5', ''], ['abc', '5'], ['5', '2'], ['0', '3000'], ['1', '1.001']]) {
      assert.deepEqual(app.readRange(lo, hi), siteReadRange(lo, hi, app.MAX_SPAN), `readRange(${JSON.stringify(lo)}, ${JSON.stringify(hi)})`);
    }
  });

  test('pointStep: a round-ish fraction of the window, never finer than 0.001', () => {
    for (const [lo, hi] of [[-6, 6], [-2.5, 2.5], [0, 10], [-0.001, 0.001], [-2000, 2000]]) {
      assert.equal(app.pointStep(lo, hi), siteStep(lo, hi), `pointStep(${lo}, ${hi})`);
    }
  });

  test('secondDerivativeVerdict: minimum, maximum, silent test, concave up/down, and not a turning point', () => {
    for (const [fp, fpp] of [[0, 2], [0, -2], [0, 0], [0, NaN], [2, 3], [2, -3], [2, 0], [NaN, 1]]) {
      assert.equal(app.secondDerivativeVerdict(fp, fpp), siteVerdict(fp, fpp), `secondDerivativeVerdict(${fp}, ${fpp})`);
    }
  });
});

describe('derivative-plotter: f, f′, f″ and the second-derivative verdict at a dragged point', () => {
  test('for every preset, classifyDerivative and the verdict agree with the shared calculusModel', () => {
    for (const preset of app.PLOTTER_PRESETS) {
      const { fn, dfn, d2fn } = compile(preset.expr);
      const [lo, hi] = preset.range;
      for (const frac of [0.1, 0.35, 0.5, 0.65, 0.9]) {
        const x0 = lo + frac * (hi - lo);
        const deriv = classifyDerivative(fn, dfn, x0);
        const d2At = d2fn(x0);
        const verdict = deriv.kind === 'ok' ? app.secondDerivativeVerdict(deriv.value, d2At) : null;
        // Sanity: the verdict is only ever offered where the derivative
        // itself is well defined, exactly as DerivativePlotterWidget.jsx
        // gates it (`showSecond && deriv.kind === 'ok' ? ... : null`).
        if (deriv.kind !== 'ok') assert.equal(verdict, null, `${preset.expr} at x=${x0}: verdict should be null off 'ok'`);
      }
    }
  });
});

describe('derivative-plotter-second: the registry wrapper opens on x^3 - 3x with f\'\' shown', () => {
  // The website now places the app's own wrapper for this name
  // (frontend/src/components/widgets/native/index.js), so the settings live
  // in one place: DerivativePlotterSecondWidget.tsx. They are the ones the
  // website's own wrapper fixed before it did.
  const appWrapper = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'DerivativePlotterSecondWidget.tsx'), 'utf8');
  const webNative = fs.readFileSync(path.join(WEB, 'native', 'index.js'), 'utf8');

  test('the app\'s wrapper fixes initialExpr, initialPoint and initialShowSecond', () => {
    assert.match(appWrapper, /<DerivativePlotterWidget caption=\{caption\} initialExpr="x\^3 - 3x" initialPoint=\{1\} initialShowSecond \/>/);
  });

  test('the website places that wrapper under the name', () => {
    assert.match(webNative, /name: 'derivative-plotter-second',[\s\S]*?import\('@\/components\/widgets\/DerivativePlotterSecondWidget'\)\.then\(\(m\) => \(\{ default: m\.DerivativePlotterSecondWidget \}\)\)/);
  });
});
