// infusion-rate parity: the app's own formatting (src/components/widgets/
// infusionRateMath.ts) runs beside the website's real source
// (InfusionRateWidget.jsx, lifted rather than retyped — see
// tests/liftSource.cjs) and must agree. rateFromDose, doseFromRate,
// concentrationOf, clamp, PRESETS, WEIGHT, CUSTOM_CONC and RATE are
// infusionRateModel.js itself, synced verbatim — widgets-sync.test.cjs is
// what proves that copy hasn't drifted, byte for byte.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { liftFunction, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('InfusionRateWidget.jsx');

const app = require('../src/components/widgets/infusionRateMath.ts');
const { rateFromDose, doseFromRate, concentrationOf, PRESETS, WEIGHT, CUSTOM_CONC, RATE } = require('../src/shared/widgets/infusionRateModel.js');

describe('infusion-rate: fmt matches the website, bit for bit', () => {
  const siteFmt = liftFunction(jsxSource, 'const fmt = (value, digits = 2) => {', ['value', 'digits']);

  test('a plain number, a null/undefined/NaN dash, and the digit count', () => {
    for (const [v, d] of [[18, 2], [0, 2], [null, 2], [undefined, 2], [NaN, 2], [0.1234, 3], [999.9, 0]]) {
      assert.equal(app.fmt(v, d), siteFmt(v, d), `fmt(${v}, ${d})`);
    }
  });
});

describe('infusion-rate: defaults match the website', () => {
  test("mode starts at 'dose', first preset, weight 12 kg, rate 18 mL/h", () => {
    jsxSource.assertMatch(/const \[mode, setMode\] = useState\('dose'\)/);
    jsxSource.assertMatch(/const \[presetIndex, setPresetIndex\] = useState\(0\)/);
    assert.equal(Number(jsxSource.match(/const \[weightKg, setWeightKg\] = useState\(([^)]*)\)/)[1]), 12);
    assert.equal(Number(jsxSource.match(/const \[rate, setRate\] = useState\(([^)]*)\)/)[1]), 18);
    jsxSource.assertMatch(/const \[dose, setDose\] = useState\(PRESETS\[0\]\.dose\.start\)/);
  });

  test('the worked example: 0.1 mcg/kg/min for a 12 kg child at 4 mcg/mL is 18 mL/h', () => {
    const preset = PRESETS[0];
    assert.equal(preset.dose.start, 0.1);
    assert.equal(concentrationOf(preset, 12), 4);
    assert.ok(Math.abs(rateFromDose({ dose: 0.1, weightKg: 12, concentration: 4 }) - 18) < 1e-9);
  });
});

describe('infusion-rate: sliders match the website (weight, dose and rate ranges)', () => {
  test('weight: WEIGHT.min to WEIGHT.sliderMax, step WEIGHT.step', () => {
    jsxSource.assertMatch(/Weight slider[\s\S]{0,40}?value=\{clamp\(weightKg, WEIGHT\.min, WEIGHT\.sliderMax\)\}/);
    jsxSource.assertMatch(/min=\{WEIGHT\.min\} max=\{WEIGHT\.sliderMax\} step=\{WEIGHT\.step\}/);
  });
  test('dose: the chosen preset\'s own range', () => {
    jsxSource.assertMatch(/Dose slider[\s\S]{0,40}?value=\{clamp\(dose, range\.min, range\.max\)\}/);
    jsxSource.assertMatch(/min=\{range\.min\} max=\{range\.max\} step=\{range\.step\}/);
  });
  test('rate: RATE.min to RATE.sliderMax, step RATE.step', () => {
    jsxSource.assertMatch(/Rate slider[\s\S]{0,40}?value=\{clamp\(rate, RATE\.min, RATE\.sliderMax\)\}/);
    jsxSource.assertMatch(/min=\{RATE\.min\} max=\{RATE\.sliderMax\} step=\{RATE\.step\}/);
  });
});

describe('infusion-rate: rateFromDose and doseFromRate agree for every preset across weight and dose/rate', () => {
  test('rate -> dose -> rate round-trips for every preset', () => {
    for (const preset of PRESETS) {
      for (const weightKg of [0.5, 5, 12, 70, 100]) {
        const concentration = preset.perKg == null && preset.concentration == null ? 100 : concentrationOf(preset, weightKg);
        const dose = (preset.dose.min + preset.dose.max) / 2;
        const rate = rateFromDose({ dose, weightKg, concentration });
        const back = doseFromRate({ rate, weightKg, concentration });
        assert.ok(Math.abs(back - dose) < 1e-9, `${preset.name} at ${weightKg} kg: round-trip dose ${dose} -> rate ${rate} -> dose ${back}`);
      }
    }
  });
});
