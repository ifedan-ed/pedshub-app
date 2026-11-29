// euler-method (and slope-field, the same widget opened on the logistic
// equation) parity: the app's own ratioText (src/components/widgets/
// eulerMath.ts) runs beside the website's real source (EulerWidget.jsx,
// lifted rather than retyped — see tests/liftSource.cjs) and must agree.
// ODE_PRESETS, compileRate, eulerSolve, rk4Solve and defaultParams are
// odeModel.js itself, synced verbatim — widgets-sync.test.cjs is what
// proves that copy hasn't drifted, byte for byte.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { liftFunction, siteSource } = require('./liftSource.cjs');

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'widgets');
const jsxSource = siteSource('EulerWidget.jsx');
const indexSource = fs.readFileSync(path.join(WEB, 'index.js'), 'utf8');
const nativeIndexSource = fs.readFileSync(path.join(WEB, 'native', 'index.js'), 'utf8');

const app = require('../src/components/widgets/eulerMath.ts');
const { ODE_PRESETS, compileRate, defaultParams, eulerSolve, rk4Solve } = require('../src/shared/widgets/odeModel.js');

describe('euler-method: ratioText matches the website, bit for bit', () => {
  const siteRatioText = liftFunction(jsxSource, 'function ratioText(e1, e2) {', ['e1', 'e2', 'fmt']);
  const { fmt } = require('../src/shared/widgets/plotHelpers.js');

  test('every edge case the website names, plus ordinary ratios', () => {
    for (const [e1, e2] of [[NaN, 1], [1, NaN], [1e-11, 1], [1, 1e-13], [4, 1], [4, 2], [0.1, 0.02]]) {
      assert.equal(app.ratioText(e1, e2), siteRatioText(e1, e2, fmt), `ratioText(${e1}, ${e2})`);
    }
  });

  test("for every preset, Euler's own halving actually produces the ratio ratioText reports", () => {
    for (const preset of ODE_PRESETS) {
      const F = compileRate(preset.expr(defaultParams(preset)));
      const dt = 0.5;
      const euler = eulerSolve(F, preset.y0, preset.T, dt);
      const half = eulerSolve(F, preset.y0, preset.T, dt / 2);
      const exactFn = preset.exact ? preset.exact(defaultParams(preset), preset.y0) : null;
      const refEnd = exactFn ? exactFn(preset.T) : rk4Solve(F, preset.y0, preset.T, preset.T / 2000).points.at(-1)[1];
      const e1 = Math.abs(euler.points.at(-1)[1] - refEnd);
      const e2 = Math.abs(half.points.at(-1)[1] - refEnd);
      assert.equal(app.ratioText(e1, e2), siteRatioText(e1, e2, fmt), `${preset.key}: ratioText(${e1}, ${e2})`);
    }
  });
});

describe('euler-method: sliders match the website (Δt, y₀, end time)', () => {
  test('Δt: 0.05 to 1, step 0.05', () => {
    jsxSource.assertMatch(/Step Δt[\s\S]{0,40}?value=\{dt\}[\s\S]{0,160}?min=\{0\.05\} max=\{1\} step=\{0\.05\}/);
  });
  test('y₀: -5 to 20, step 0.1', () => {
    jsxSource.assertMatch(/Start value y₀[\s\S]{0,40}?value=\{y0\}[\s\S]{0,160}?min=\{-5\} max=\{20\} step=\{0\.1\}/);
  });
  test('End time: 1 to 20, step 0.5', () => {
    jsxSource.assertMatch(/End time[\s\S]{0,40}?value=\{T\}[\s\S]{0,160}?min=\{1\} max=\{20\} step=\{0\.5\}/);
  });
  test('default Δt is 0.5', () => {
    assert.equal(Number(jsxSource.match(/const \[dt, setDt\] = useState\(([^)]*)\)/)[1]), 0.5);
  });
});

describe('euler-method: the instability check for decay (params.k * dt > 2) is the same condition', () => {
  test("both sides flag it the same way", () => {
    jsxSource.assertMatch(/presetKey === 'decay' && params\.k \* dt > 2/);
    const tsxSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'EulerWidget.tsx'), 'utf8');
    assert.match(tsxSource, /presetKey === "decay" && params\.k \* dt > 2/);
  });
});

describe('slope-field: the registry wrapper opens on the logistic preset', () => {
  // The website places this very wrapper now (frontend/src/components/
  // widgets/native/index.js), where it had its own, which fixed
  // initialPreset: 'logistic' — the same as below.
  test("the website's slope-field is the app's SlopeFieldWidget", () => {
    assert.match(indexSource, /'slope-field': SlopeField,/);
    assert.match(nativeIndexSource, /name: 'slope-field',[\s\S]*?import\('@\/components\/widgets\/SlopeFieldWidget'\)\.then\(\(m\) => \(\{ default: m\.SlopeFieldWidget \}\)\)/);
  });

  test('the app opens EulerWidget on the same preset', () => {
    const wrapperSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'SlopeFieldWidget.tsx'), 'utf8');
    assert.match(wrapperSource, /initialPreset="logistic"/);
  });
});
