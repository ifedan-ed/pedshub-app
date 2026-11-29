// laplace-alveoli parity: the app's own data and maths (src/components/
// widgets/laplaceAlveoliMath.ts) run beside the website's real source
// (LaplaceAlveoliWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree bit for bit.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, liftArrow, liftValue, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('LaplaceAlveoliWidget.jsx');

const app = require('../src/components/widgets/laplaceAlveoliMath.ts');

describe('laplace-alveoli: NO_SURFACTANT_TENSION and EQUAL_WITHIN match the website', () => {
  test('NO_SURFACTANT_TENSION is 50 dyn/cm', () => {
    assert.equal(liftValue(jsxSource, 'NO_SURFACTANT_TENSION'), app.NO_SURFACTANT_TENSION);
  });
  test('EQUAL_WITHIN is 0.5 cm H2O', () => {
    assert.equal(liftValue(jsxSource, 'EQUAL_WITHIN'), app.EQUAL_WITHIN);
  });

  test('sliders: radius A and B, both 25–150 step 5', () => {
    jsxSource.assertMatch(/Radius of alveolus \{name\}[\s\S]{0,120}?min="25" max="150" step="5"/);
  });

  test('default rA 50, rB 100, surfactant off', () => {
    assert.equal(Number(jsxSource.match(/const \[rA, setRA\] = useState\(([^)]*)\)/)[1]), 50);
    assert.equal(Number(jsxSource.match(/const \[rB, setRB\] = useState\(([^)]*)\)/)[1]), 100);
    jsxSource.assertMatch(/const \[surfactant, setSurfactant\] = useState\(false\)/);
  });
});

describe('laplace-alveoli: tension, alveolus and flowBetween match the website, bit for bit', () => {
  const siteTensionRaw = liftFunction(jsxSource, 'export function tension(radius, surfactant) {', ['radius', 'surfactant', 'NO_SURFACTANT_TENSION']);
  const siteTension = (radius, surfactant) => siteTensionRaw(radius, surfactant, app.NO_SURFACTANT_TENSION);
  const siteAlveolusRaw = liftFunction(jsxSource, 'export function alveolus(radius, surfactant) {', ['radius', 'surfactant', 'tension']);
  const siteAlveolus = (radius, surfactant) => siteAlveolusRaw(radius, surfactant, siteTension);
  const siteFlowBetween = liftFunction(jsxSource, 'export function flowBetween(a, b) {', ['a', 'b', 'EQUAL_WITHIN']);

  test('tension: with and without surfactant, across the slider range', () => {
    for (let r = 25; r <= 150; r += 5) {
      for (const surfactant of [false, true]) {
        assert.equal(app.tension(r, surfactant), siteTension(r, surfactant), `tension(${r}, ${surfactant})`);
      }
    }
  });

  test('alveolus: radius, T and P, across the slider range', () => {
    for (let r = 25; r <= 150; r += 5) {
      for (const surfactant of [false, true]) {
        assert.deepEqual(app.alveolus(r, surfactant), siteAlveolus(r, surfactant), `alveolus(${r}, ${surfactant})`);
      }
    }
  });

  test('flowBetween: every pair of radii, with and without surfactant', () => {
    for (let rA = 25; rA <= 150; rA += 5) {
      for (let rB = 25; rB <= 150; rB += 5) {
        for (const surfactant of [false, true]) {
          const A = app.alveolus(rA, surfactant);
          const B = app.alveolus(rB, surfactant);
          assert.equal(app.flowBetween(A, B), siteFlowBetween(A, B, app.EQUAL_WITHIN), `flowBetween(r=${rA}, r=${rB}, surfactant=${surfactant})`);
        }
      }
    }
  });

  test('without surfactant, the smaller alveolus always empties into the larger', () => {
    const A = app.alveolus(50, false);
    const B = app.alveolus(100, false);
    assert.equal(app.flowBetween(A, B), 'AtoB');
  });

  test('equal radii give equal pressures: no flow either way', () => {
    const A = app.alveolus(80, false);
    const B = app.alveolus(80, false);
    assert.equal(app.flowBetween(A, B), null);
  });
});

describe('laplace-alveoli: fmt1 and fmtT match the website, bit for bit', () => {
  const siteFmt1 = liftArrow(jsxSource, 'fmt1');
  const siteFmtT = liftArrow(jsxSource, 'fmtT');

  test('fmt1: one decimal place, for a spread of pressures', () => {
    for (const v of [0, 0.04, 0.449, 0.45, 1.2345, 12.3456, -0.01]) {
      assert.equal(app.fmt1(v), siteFmt1(v), `fmt1(${v})`);
    }
  });

  test('fmtT: a whole number prints without a decimal point, a fraction keeps up to two places', () => {
    for (const v of [50, 50.001, 49.999, 5.5, 29.996, 30.004, 17.125]) {
      assert.equal(app.fmtT(v), siteFmtT(v), `fmtT(${v})`);
    }
  });
});
