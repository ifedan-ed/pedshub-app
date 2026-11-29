// find-e parity: the app's own data and maths (src/components/widgets/
// findEMath.ts) run beside the website's real source (FindEWidget.jsx,
// lifted rather than retyped — see tests/liftSource.cjs) and must agree.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftValue, liftArrow, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('FindEWidget.jsx');

const app = require('../src/components/widgets/findEMath.ts');

describe('find-e: H_SMALL, X_RANGE and slopeAtZero match the website', () => {
  test('H_SMALL and X_RANGE', () => {
    assert.equal(liftValue(jsxSource, 'H_SMALL'), app.H_SMALL);
    assert.deepEqual(liftValue(jsxSource, 'X_RANGE'), app.X_RANGE);
    assert.equal(app.H_SMALL, 1e-4);
  });

  test('slopeAtZero: the difference quotient (bʰ − 1)/h, for several bases and steps', () => {
    const site = liftArrow(jsxSource, 'slopeAtZero');
    for (const b of [1.5, 2, Math.E, 3, 4]) {
      for (const h of [app.H_SMALL, 1e-6, 0.01]) {
        assert.equal(app.slopeAtZero(b, h), site(b, h), `slopeAtZero(${b}, ${h})`);
      }
      // The default step, used when the widget calls slopeAtZero(b) alone.
      assert.equal(app.slopeAtZero(b), site(b, app.H_SMALL), `slopeAtZero(${b}) with the default h`);
    }
  });

  test('b = e is the base whose slope at 0 is 1 (ln e = 1)', () => {
    assert.ok(Math.abs(Math.log(Math.E) - 1) < 1e-9);
    assert.ok(Math.abs(app.slopeAtZero(Math.E) - 1) < 1e-3);
  });

  test('the base slider runs 1.5 to 4, step 0.001', () => {
    jsxSource.assertMatch(/Base b[\s\S]{0,160}?min=\{1\.5\} max=\{4\} step=\{0\.001\}/);
  });
});
