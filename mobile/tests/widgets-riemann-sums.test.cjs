// riemann-sums parity: the app's own data and maths (src/components/
// widgets/riemannSumsMath.ts) run beside the website's real source
// (RiemannSumsWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('RiemannSumsWidget.jsx');

const app = require('../src/components/widgets/riemannSumsMath.ts');
const { compile, PRESET_FUNCTIONS, riemannSum, adaptiveSimpson, scanIntegrand } = require('../src/shared/widgets/calculusModel.js');
const { fmt } = require('../src/shared/widgets/plotHelpers.js');

describe('riemann-sums: METHODS, FIRST_ORDER, TYPED_WINDOW and the slider step match the website', () => {
  test('METHODS, in order', () => {
    assert.deepEqual(liftValue(jsxSource, 'METHODS'), app.METHODS);
  });

  test('FIRST_ORDER: left and right are error ∝ 1/n; midpoint and trapezoid are not', () => {
    const site = liftValue(jsxSource, 'FIRST_ORDER');
    assert.deepEqual([...site].sort(), [...app.FIRST_ORDER].sort());
  });

  test('TYPED_WINDOW', () => {
    assert.deepEqual(liftValue(jsxSource, 'TYPED_WINDOW'), app.TYPED_WINDOW);
  });

  test('n panels slider: 1 to 200, step 1', () => {
    jsxSource.assertMatch(/n panels[\s\S]{0,160}?min=\{1\} max=\{200\} step=\{1\}/);
  });

  test('sliderStep: 0.05 for a window of 8 or less, 0.1 for a wider one', () => {
    const stepExpr = jsxSource.exec(/const sliderStep = (.+)/)[1];
    const siteStep = new Function('wHi', 'wLo', `return (${stepExpr})`);
    for (const [wLo, wHi] of [[-2, 4], [0.3, 4], [-10, 10], [-6.3, 6.3]]) {
      assert.equal(app.sliderStepFor(wLo, wHi), siteStep(wHi, wLo), `sliderStep(${wLo}, ${wHi})`);
    }
  });
});

describe('riemann-sums: windowFor and shrinkText match the website', () => {
  const siteWindowFor = liftFunction(jsxSource, 'function windowFor(text) {', ['text', 'PRESET_FUNCTIONS', 'TYPED_WINDOW']);
  const siteShrinkText = liftFunction(jsxSource, 'function shrinkText(e1, e2) {', ['e1', 'e2', 'fmt']);

  test('windowFor: a preset\'s own window (or range), or TYPED_WINDOW for anything typed', () => {
    for (const preset of PRESET_FUNCTIONS) {
      assert.deepEqual(app.windowFor(preset.expr), siteWindowFor(preset.expr, PRESET_FUNCTIONS, app.TYPED_WINDOW), preset.expr);
    }
    assert.deepEqual(app.windowFor('x^2 + 1'), siteWindowFor('x^2 + 1', PRESET_FUNCTIONS, app.TYPED_WINDOW));
    // 1/x's window runs through its own pole on purpose.
    assert.deepEqual(app.windowFor('1/x'), [-2, 4]);
  });

  test('shrinkText: a ratio, or the words for an exact or limitless case', () => {
    for (const [e1, e2] of [[0.08, 0.02], [1e-12, 0.01], [0.01, 1e-14], [NaN, 0.01], [0.01, NaN]]) {
      assert.equal(app.shrinkText(e1, e2), siteShrinkText(e1, e2, fmt), `shrinkText(${e1}, ${e2})`);
    }
  });
});

describe('riemann-sums: riemannSum, adaptiveSimpson and scanIntegrand agree with the shared calculusModel', () => {
  test('every method, doubling n, against the adaptive-Simpson reference — for every preset', () => {
    for (const preset of PRESET_FUNCTIONS) {
      const { fn } = compile(preset.expr);
      const [a, b] = preset.range;
      const scan = scanIntegrand(fn, a, b);
      if (!scan.ok) continue;
      const reference = adaptiveSimpson(fn, a, b, 1e-12);
      for (const method of app.METHODS.map((m) => m.key)) {
        const n10 = riemannSum({ fn, a, b, n: 10, method });
        const n20 = riemannSum({ fn, a, b, n: 20, method });
        const err10 = Math.abs(n10.sum - reference);
        const err20 = Math.abs(n20.sum - reference);
        assert.ok(Number.isFinite(err10) && Number.isFinite(err20), `${preset.expr} ${method}: finite errors`);
        // First-order methods roughly halve their error when n doubles;
        // second-order methods roughly quarter it. "Roughly" because these
        // are real curves, not asymptotic limits — generous bounds, not a
        // retyped formula, catch a method wired to the wrong order.
        if (err10 > 1e-8) {
          const ratio = err10 / err20;
          if (app.FIRST_ORDER.has(method)) assert.ok(ratio > 1.3, `${preset.expr} ${method}: expected roughly ÷2, got ÷${ratio.toFixed(2)}`);
          else assert.ok(ratio > 2.5, `${preset.expr} ${method}: expected roughly ÷4, got ÷${ratio.toFixed(2)}`);
        }
      }
    }
  });

  test('1/x on a window through its own pole: scanIntegrand says improper, not a confident number', () => {
    const { fn } = compile('1/x');
    const scan = scanIntegrand(fn, -2, 4);
    assert.equal(scan.ok, false);
    assert.equal(scan.reason, 'unbounded');
  });
});
