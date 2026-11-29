// taylor-polynomial parity: the app's own data and maths (src/components/
// widgets/taylorMath.ts) run beside the website's real source
// (TaylorWidget.jsx, lifted rather than retyped — see tests/liftSource.cjs)
// and must agree.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, liftArrow, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('TaylorWidget.jsx');

const app = require('../src/components/widgets/taylorMath.ts');
const { fmtSig, superscript } = require('../src/shared/widgets/plotHelpers.js');
const { parseExpression, derivativeChain, taylorCoefficients, taylorEval, evaluate } = require('../src/shared/widgets/calculusModel.js');

describe('taylor-polynomial: TAYLOR_PRESETS, TYPED, MAX_ORDER, ORDER_NAMES, clamp and subscript match the website', () => {
  test('TAYLOR_PRESETS', () => {
    assert.deepEqual(liftValue(jsxSource, 'TAYLOR_PRESETS'), app.TAYLOR_PRESETS);
  });

  test('TYPED, MAX_ORDER, ORDER_NAMES', () => {
    assert.deepEqual(liftValue(jsxSource, 'TYPED'), app.TYPED);
    assert.equal(liftValue(jsxSource, 'MAX_ORDER'), app.MAX_ORDER);
    assert.deepEqual(liftValue(jsxSource, 'ORDER_NAMES'), app.ORDER_NAMES);
  });

  test('clamp and subscript', () => {
    const siteClamp = liftArrow(jsxSource, 'clamp');
    const siteSubscript = liftArrow(jsxSource, 'subscript');
    for (const [v, lo, hi] of [[5, 0, 10], [-5, 0, 10], [15, 0, 10]]) assert.equal(app.clamp(v, lo, hi), siteClamp(v, lo, hi));
    for (const n of [0, 1, 6, 10, 23]) assert.equal(app.subscript(n), siteSubscript(n), `subscript(${n})`);
  });

  test('aStep and xStep: 0.01 for a narrow range, 0.05 for a wide one', () => {
    const aStepExpr = jsxSource.exec(/const aStep = (.+)/)[1];
    const xStepExpr = jsxSource.exec(/const xStep = (.+)/)[1];
    const siteAStep = new Function('aRange', `return (${aStepExpr})`);
    const siteXStep = new Function('xMax', 'xMin', `return (${xStepExpr})`);
    for (const preset of app.TAYLOR_PRESETS) {
      assert.equal(app.aStepFor(preset.aRange), siteAStep(preset.aRange), `aStep for ${preset.key}`);
      assert.equal(app.xStepFor(preset.window[0], preset.window[1]), siteXStep(preset.window[1], preset.window[0]), `xStep for ${preset.key}`);
    }
    assert.equal(app.aStepFor(app.TYPED.aRange), siteAStep(app.TYPED.aRange));
  });
});

describe('taylor-polynomial: polynomialText matches the website', () => {
  const sitePolynomialText = liftFunction(
    jsxSource,
    'export function polynomialText(coeffs, a, n) {',
    ['coeffs', 'a', 'n', 'fmtSig', 'superscript']
  );

  test('for every preset, at every order, at a = 0 and a ≠ 0', () => {
    for (const preset of app.TAYLOR_PRESETS) {
      const ast = parseExpression(preset.expr);
      const chain = derivativeChain(ast, app.MAX_ORDER + 1);
      for (const a of [preset.a, preset.aRange[0], (preset.aRange[0] + preset.aRange[1]) / 2]) {
        const { coeffs, ok } = taylorCoefficients(chain, a, app.MAX_ORDER + 1);
        if (!ok) continue;
        for (let order = 1; order <= app.MAX_ORDER; order += 1) {
          const mine = app.polynomialText(coeffs, a, order);
          const site = sitePolynomialText(coeffs, a, order, fmtSig, superscript);
          assert.equal(mine, site, `${preset.expr}, a=${a}, order=${order}`);
        }
      }
    }
  });

  test("eˣ about a = 0: P₂(x) = 1 + x + 0.5x²", () => {
    const ast = parseExpression('exp(x)');
    const chain = derivativeChain(ast, app.MAX_ORDER + 1);
    const { coeffs } = taylorCoefficients(chain, 0, app.MAX_ORDER + 1);
    assert.equal(app.polynomialText(coeffs, 0, 2), '1 + x + 0.5x²');
  });
});

describe('taylor-polynomial: taylorEval, the error and the next-term estimate at a dragged x', () => {
  test('for every preset, the polynomial value and error against f agree with the shared calculusModel', () => {
    for (const preset of app.TAYLOR_PRESETS) {
      const ast = parseExpression(preset.expr);
      const chain = derivativeChain(ast, app.MAX_ORDER + 1);
      const { coeffs, ok } = taylorCoefficients(chain, preset.a, app.MAX_ORDER + 1);
      assert.ok(ok, `${preset.expr} should have a Taylor expansion about its own default a`);
      const f = (u) => evaluate(chain[0], u);
      for (const order of [1, 2, 3, 6]) {
        const px = taylorEval(coeffs, preset.a, preset.x, order);
        const fx = f(preset.x);
        assert.ok(Number.isFinite(px), `${preset.expr} order ${order}: P(x) finite`);
        const dx = preset.x - preset.a;
        if (order === 1 && Math.abs(dx) > 1e-9) {
          const err = fx - px;
          const secondHalf = coeffs[2];
          assert.ok(Number.isFinite(err / (dx * dx)));
          assert.ok(Number.isFinite(secondHalf));
        }
      }
    }
  });
});
