// buffer-capacity parity: the app's own data and maths (src/components/
// widgets/bufferCapacityMath.ts) run beside the website's real source
// (BufferCapacityWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree bit for bit.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftValue, liftArrow, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('BufferCapacityWidget.jsx');

const app = require('../src/components/widgets/bufferCapacityMath.ts');

describe('buffer-capacity: BUFFER_PRESETS and PH_RANGE match the website', () => {
  test('BUFFER_PRESETS', () => {
    assert.deepEqual(liftValue(jsxSource, 'BUFFER_PRESETS'), app.BUFFER_PRESETS);
  });

  test('PH_RANGE', () => {
    assert.deepEqual(liftValue(jsxSource, 'PH_RANGE'), app.PH_RANGE);
  });

  test('sliders: pKa 3–10 step 0.01; C 1–50 step 1; pH over PH_RANGE step 0.01', () => {
    jsxSource.assertMatch(/pKa[\s\S]{0,120}?min=\{3\} max=\{10\} step=\{0\.01\}/);
    jsxSource.assertMatch(/Total buffer C[\s\S]{0,160}?min=\{1\} max=\{50\} step=\{1\}/);
    jsxSource.assertMatch(/>pH<[\s\S]{0,160}?min=\{xMin\} max=\{xMax\} step=\{0\.01\}/);
  });

  test('default pKa, C and pH', () => {
    assert.equal(Number(jsxSource.match(/const \[pKa, setPKa\] = useState\(([^)]*)\)/)[1]), 6.1);
    assert.equal(Number(jsxSource.match(/const \[C, setC\] = useState\(([^)]*)\)/)[1]), 25);
    assert.equal(Number(jsxSource.match(/const \[pH, setPH\] = useState\(([^)]*)\)/)[1]), 7.4);
  });
});

describe('buffer-capacity: fractionBase, bufferCapacity and maxBufferCapacity match the website, bit for bit', () => {
  const siteFraction = liftArrow(jsxSource, 'fractionBase');
  const siteCapacity = liftFunction(jsxSource, 'export function bufferCapacity(pH, pKa, C) {', ['pH', 'pKa', 'C']);
  const siteMax = liftArrow(jsxSource, 'maxBufferCapacity');

  test('fractionBase: the titration curve, for every preset across the pH range', () => {
    for (const preset of app.BUFFER_PRESETS) {
      for (let pH = 2; pH <= 12; pH += 0.5) {
        assert.equal(app.fractionBase(pH, preset.pKa), siteFraction(pH, preset.pKa), `fractionBase(${pH}, ${preset.pKa})`);
      }
    }
  });

  test('bufferCapacity: for every preset, across pH and C', () => {
    for (const preset of app.BUFFER_PRESETS) {
      for (let pH = 2; pH <= 12; pH += 0.5) {
        for (const C of [1, 25, 50]) {
          assert.equal(app.bufferCapacity(pH, preset.pKa, C), siteCapacity(pH, preset.pKa, C), `bufferCapacity(${pH}, ${preset.pKa}, ${C})`);
        }
      }
    }
  });

  test('maxBufferCapacity: 2.303C/4 ≈ 0.576C', () => {
    for (const C of [1, 25, 50]) {
      assert.equal(app.maxBufferCapacity(C), siteMax(C), `maxBufferCapacity(${C})`);
      assert.ok(Math.abs(app.maxBufferCapacity(C) - 0.576 * C) < 0.002 * C);
    }
  });

  test('β peaks at pH = pKa, and bicarbonate at 7.4 sits well under its maximum', () => {
    const peak = app.bufferCapacity(6.1, 6.1, 25);
    for (const pH of [4, 5, 7, 7.4, 9]) assert.ok(app.bufferCapacity(pH, 6.1, 25) <= peak);
    const share = app.bufferCapacity(7.4, 6.1, 25) / app.maxBufferCapacity(25);
    assert.ok(share < 0.25, `bicarbonate at 7.4 should sit under a quarter of its max, got ${share}`);
  });
});
