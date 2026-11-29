// time-constants parity: breathModel, volumeControlModel and
// DRIVING_PRESSURE are timeConstantModel.js, synced verbatim from the
// website — widgets-sync.test.cjs is what proves that copy hasn't
// drifted, byte for byte. This test proves the widget's own local data
// (src/components/widgets/timeConstantsMath.ts: SLIDERS, START, PRESETS,
// fmt) matches the website's real source (TimeConstantsWidget.jsx, lifted
// rather than retyped — see tests/liftSource.cjs), then runs the shared
// model at the slider positions those presets set and checks the numbers
// against the worked example the website's own comments state.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { liftArrow, liftValue, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('TimeConstantsWidget.jsx');
const tsxSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'TimeConstantsWidget.tsx'), 'utf8');

const app = require('../src/components/widgets/timeConstantsMath.ts');
const { breathModel, DRIVING_PRESSURE } = require('../src/shared/widgets/timeConstantModel.js');

describe('time-constants: SLIDERS, START and PRESETS match the website', () => {
  test('SLIDERS: every slider, its label, unit, range and step — and, for dP/Vt, its mode', () => {
    assert.deepEqual(liftValue(jsxSource, 'SLIDERS'), app.SLIDERS);
  });

  test('START: dP defaults to DRIVING_PRESSURE, Vt to 150, mode to pc', () => {
    assert.deepEqual(liftValue(jsxSource, 'START', { DRIVING_PRESSURE }), app.START);
    assert.equal(app.START.dP, DRIVING_PRESSURE);
  });

  test('PRESETS: the four presets named in the article, in order', () => {
    assert.deepEqual(liftValue(jsxSource, 'PRESETS'), app.PRESETS);
  });

  test('fmt matches the website, bit for bit', () => {
    const siteFmt = liftArrow(jsxSource, 'fmt');
    for (const [v, d] of [[1, undefined], [0.4, undefined], [0, 1], [12.345, 1], [-0.05, 2]]) {
      const args = d === undefined ? [v] : [v, d];
      assert.equal(app.fmt(...args), siteFmt(...args), `fmt(${args.join(', ')})`);
    }
  });

  test('the widget opens on PRESETS[0] with START spread under it, pressure control by default', () => {
    jsxSource.assertMatch(/const \[values, setValues\] = useState\(\{ \.\.\.START, \.\.\.PRESETS\[0\]\.values \}\)/);
  });
});

describe('time-constants: breathModel at the preset slider positions matches the worked example', () => {
  test("'Starting point': τ_I 0.4 s, τ_E 0.6 s, three of each — the article's own numbers", () => {
    const preset = app.PRESETS.find((p) => p.name === 'Starting point');
    const model = breathModel({ ...app.START, ...preset.values, drivingPressure: app.START.dP });
    assert.ok(Math.abs(model.tauI - 0.4) < 1e-9, `tauI = ${model.tauI}`);
    assert.ok(Math.abs(model.tauE - 0.6) < 1e-9, `tauE = ${model.tauE}`);
    assert.ok(Math.abs(model.tiInTauI - 3) < 0.01, `T_I in τ_I = ${model.tiInTauI}`);
    assert.ok(Math.abs(model.teInTauE - 3) < 0.01, `T_E in τ_E = ${model.teInTauE}`);
  });

  test('every preset runs through the same shared model without blowing up', () => {
    for (const preset of app.PRESETS) {
      const model = breathModel({ ...app.START, ...preset.values, drivingPressure: app.START.dP });
      assert.ok(Number.isFinite(model.tauI) && model.tauI > 0, `${preset.name}: tauI`);
      assert.ok(Number.isFinite(model.tauE) && model.tauE > 0, `${preset.name}: tauE`);
      assert.ok(Number.isFinite(model.trapped) && model.trapped >= 0, `${preset.name}: trapped`);
      assert.ok(model.points.length > 0, `${preset.name}: points`);
    }
  });

  test('narrower airways (Re tripled) trap more gas at the same rate — the article\'s point', () => {
    const base = app.PRESETS.find((p) => p.name === 'Starting point');
    const narrow = app.PRESETS.find((p) => p.name === 'Narrow airways');
    const baseModel = breathModel({ ...app.START, ...base.values, drivingPressure: app.START.dP });
    const narrowModel = breathModel({ ...app.START, ...narrow.values, drivingPressure: app.START.dP });
    assert.ok(narrowModel.trapped > baseModel.trapped);
  });
});

describe("time-constants: the plot's tick spacing and tick count match the website", () => {
  test('yTicks is 4 gridlines, and tStep steps down from 4s to 0.5s by the same thresholds', () => {
    jsxSource.assertMatch(/const yTicks = 4/);
    jsxSource.assertMatch(/const tStep = t1 > 12 \? 4 : t1 > 6 \? 2 : t1 > 3 \? 1 : 0\.5/);
    assert.match(tsxSource, /const yTicks = 4/);
    assert.match(tsxSource, /const tStep = t1 > 12 \? 4 : t1 > 6 \? 2 : t1 > 3 \? 1 : 0\.5/);
  });

  test('the plot height, padding and vmax headroom (×1.12) match', () => {
    jsxSource.assertMatch(/const H = narrow \? 210 : 270/);
    jsxSource.assertMatch(/const pad = \{ l: narrow \? 38 : 46, r: 10, t: 12, b: 32 \}/);
    jsxSource.assertMatch(/\* 1\.12/);
    assert.match(tsxSource, /const H = narrow \? 210 : 270/);
    assert.match(tsxSource, /const pad = \{ l: narrow \? 38 : 46, r: 10, t: 12, b: 32 \}/);
    assert.match(tsxSource, /\* 1\.12/);
  });
});

describe('time-constants: subLabel renders a slider\'s subscripted label as plain text', () => {
  test('R_I, R_E and T_I, T_E get Unicode subscript letters; a label with no underscore is unchanged', () => {
    assert.equal(app.subLabel('Resistance in, R_I'), 'Resistance in, Rᵢ');
    assert.equal(app.subLabel('Resistance out, R_E'), 'Resistance out, Rₑ');
    assert.equal(app.subLabel('Inspiratory time T_I'), 'Inspiratory time Tᵢ');
    assert.equal(app.subLabel('Rate'), 'Rate');
  });
});
