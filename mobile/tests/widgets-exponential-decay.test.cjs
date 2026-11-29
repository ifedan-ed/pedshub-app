// exponential-decay (and its siblings repeated-dosing, iv-infusion,
// oral-absorption, semi-log-decay) parity: the app's own derived state
// (src/components/widgets/exponentialDecayMath.ts) runs beside the
// website's real source (ExponentialDecayWidget.jsx) for the same control
// values and must give the same numbers. Where the website computes a
// value inline rather than in a named function, it is lifted as a span of
// its own source text (liftSpan — see tests/liftSource.cjs) rather than
// retyped by hand; React's useMemo is stubbed to call its callback right
// away, since a plain function call has no hooks of its own. The
// arithmetic underneath (kFromHalfLife, kFromTwoLevels, timeOfPeak,
// curveSamples, steadyState, the AUCs, concentrationAt,
// accumulationFactor) is pkModel.js itself, synced verbatim —
// widgets-sync.test.cjs is what proves that copy hasn't drifted, byte for
// byte.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { liftArrow, liftFunction, liftSpan, liftValue, siteSource } = require('./liftSource.cjs');

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'widgets');
const WIDGETS_DIR = path.join(__dirname, '..', 'src', 'components', 'widgets');
const jsxSource = siteSource('ExponentialDecayWidget.jsx');
const indexSource = fs.readFileSync(path.join(WEB, 'index.js'), 'utf8');
const nativeIndexSource = fs.readFileSync(path.join(WEB, 'native', 'index.js'), 'utf8');

const app = require('../src/components/widgets/exponentialDecayMath.ts');
const pk = require('../src/shared/widgets/pkModel.js');

// A stand-in for React's useMemo: called with no dependency tracking, it
// simply runs the callback — exactly what the lifted span needs, since
// nothing here re-renders.
const useMemo = (fn) => fn();

describe('exponential-decay: MODES, MAX_DOSES, MAX_KEEP_DOSING and clamp match the website', () => {
  test('MODES: the three ways a drug is given', () => {
    assert.deepEqual(liftValue(jsxSource, 'MODES'), app.MODES);
  });
  test('MAX_DOSES and MAX_KEEP_DOSING', () => {
    assert.equal(liftValue(jsxSource, 'MAX_DOSES'), app.MAX_DOSES);
    assert.equal(liftValue(jsxSource, 'MAX_KEEP_DOSING'), app.MAX_KEEP_DOSING);
  });
  test('clamp', () => {
    const siteClamp = liftArrow(jsxSource, 'clamp');
    for (const [v, lo, hi] of [[5, 0, 10], [-5, 0, 10], [15, 0, 10]]) {
      assert.equal(app.clamp(v, lo, hi), siteClamp(v, lo, hi), `clamp(${v}, ${lo}, ${hi})`);
    }
  });
});

describe('exponential-decay: logTicks matches the website, bit for bit', () => {
  const siteLogTicks = liftFunction(jsxSource, 'function logTicks(lo, hi) {', ['lo', 'hi', 'fmtSig']);
  const { fmtSig } = require('../src/shared/widgets/plotHelpers.js');

  test('a one-decade window, and a wide multi-decade one', () => {
    for (const [lo, hi] of [[-1, 1], [0, 0.5], [-3, 2]]) {
      assert.deepEqual(app.logTicks(lo, hi), siteLogTicks(lo, hi, fmtSig), `logTicks(${lo}, ${hi})`);
    }
  });
});

// The span ExponentialDecayWidget.jsx runs on every render, from `const k =
// ...` through `const tPeak = ...` — never its own function, so it is
// lifted as plain text (liftSpan) and run with every free identifier it
// reads (state, the imported pkModel functions, and the file's own
// top-level MAX_KEEP_DOSING and clamp) passed in explicitly.
const PARAMS = [
  'mode', 'elim', 'cl', 'V', 'halfLife', 'kFromHalfLife', 'tau', 'count', 'keepDosing', 'twoLevels', 'levels',
  'kFromTwoLevels', 'infusionHours', 'MAX_KEEP_DOSING', 'ka', 'timeOfPeak', 'dose', 'F', 'rate', 'loading',
  'useMemo', 'curveSamples', 'steadyState', 'aucBetween', 'steadyIntervalAuc', 'singleDoseAuc', 'clamp', 'readT',
  'concentrationAt', 'accumulationFactor',
];
const siteDerive = liftSpan(
  jsxSource,
  "const k = elim === 'cl' ? cl / V : kFromHalfLife(halfLife)",
  "const tPeak = mode === 'oral' ? timeOfPeak(k, ka) : NaN",
  PARAMS,
  '{ k, tHalf, CL, repeated, single, twoLv, tEnd, doseCount, p, pts, ss, shaded, shadedAuc, ssAuc, oneDoseAuc, defaultT, t, cAtT, lastDose, dosingNow, R, tPeak }',
);
const siteClamp = liftArrow(jsxSource, 'clamp');

function runSite(input) {
  return siteDerive(
    input.mode, input.elim, input.cl, input.V, input.halfLife, pk.kFromHalfLife, input.tau, input.count,
    input.keepDosing, input.twoLevels, input.levels, pk.kFromTwoLevels, input.infusionHours, app.MAX_KEEP_DOSING,
    input.ka, pk.timeOfPeak, input.dose, input.F, input.rate, input.loading, useMemo, pk.curveSamples,
    pk.steadyState, pk.aucBetween, pk.steadyIntervalAuc, pk.singleDoseAuc, siteClamp, input.readT,
    pk.concentrationAt, pk.accumulationFactor,
  );
}

function scenarios() {
  const base = {
    mode: 'bolus', elim: 'halflife', cl: 2, V: 10, halfLife: 6, tau: 8, count: 4, keepDosing: false,
    twoLevels: false, levels: { c1: '8', t1: '1', c2: '2', t2: '7' }, infusionHours: 36, ka: 1, dose: 100,
    F: 0.8, rate: 20, loading: false, readT: null,
  };
  return [
    { ...base },
    { ...base, keepDosing: true },
    { ...base, loading: true },
    { ...base, mode: 'infusion' },
    { ...base, mode: 'infusion', infusionHours: 10 },
    { ...base, mode: 'oral', count: 1 }, // single
    { ...base, mode: 'oral', count: 3, ka: 0.6 },
    { ...base, elim: 'cl', cl: 1.5 },
    { ...base, twoLevels: true },
    { ...base, twoLevels: true, levels: { c1: '2', t1: '1', c2: '8', t2: '7' } }, // rising, not falling: error
    { ...base, readT: 5 },
    { ...base, count: 1 }, // single, bolus
  ];
}

describe('exponential-decay: deriveState matches the website, field by field, for every scenario', () => {
  test('k, half-life, CL, repeated, single, twoLv, tEnd, doseCount, p, pts, ss, shaded, the AUCs, defaultT, t, cAtT, lastDose, dosingNow, R, tPeak', () => {
    const numeric = ['k', 'tHalf', 'CL', 'tEnd', 'doseCount', 'shadedAuc', 'ssAuc', 'oneDoseAuc', 'defaultT', 't', 'cAtT', 'lastDose', 'R', 'tPeak'];
    const boolean = ['repeated', 'single', 'dosingNow'];
    for (const input of scenarios()) {
      const site = runSite(input);
      const mine = app.deriveState(input);
      const label = JSON.stringify(input);
      for (const key of numeric) {
        if (Number.isNaN(site[key])) assert.ok(Number.isNaN(mine[key]), `${label}: ${key} should be NaN`);
        else assert.equal(mine[key], site[key], `${label}: ${key}`);
      }
      for (const key of boolean) assert.equal(mine[key], site[key], `${label}: ${key}`);
      assert.deepEqual(mine.twoLv, site.twoLv, `${label}: twoLv`);
      assert.deepEqual(mine.p, site.p, `${label}: p`);
      assert.deepEqual(mine.shaded, site.shaded, `${label}: shaded`);
      assert.deepEqual(mine.ss, site.ss, `${label}: ss`);
      assert.deepEqual(mine.pts, site.pts, `${label}: pts`);
    }
  });
});

describe('exponential-decay: yDomainInfo matches the website', () => {
  const siteYDomain = liftSpan(
    jsxSource,
    'const peak = Math.max(...pts.map(([, c]) => c), band ? ss.max : 0, twoLv && !twoLv.error ? twoLv.c0 : 0, 1e-9)',
    'const yDomain = logScale ? [Math.log10(floor), Math.log10(top)] : [0, top]',
    ['pts', 'band', 'ss', 'twoLv', 'logScale'],
    '{ peak, top, lowest, floor, yDomain }',
  );

  test('linear and log scale, with and without the steady-state band, with and without two levels', () => {
    for (const input of scenarios()) {
      const site = runSite(input);
      for (const band of [false, true]) {
        for (const logScale of [false, true]) {
          const siteY = siteYDomain(site.pts, band, site.ss, site.twoLv, logScale);
          const mineY = app.yDomainInfo(site.pts, site.ss, site.twoLv, band, logScale);
          const label = `${JSON.stringify(input)} band=${band} log=${logScale}`;
          assert.equal(mineY.peak, siteY.peak, `${label}: peak`);
          assert.equal(mineY.top, siteY.top, `${label}: top`);
          assert.equal(mineY.lowest, siteY.lowest, `${label}: lowest`);
          assert.equal(mineY.floor, siteY.floor, `${label}: floor`);
          assert.deepEqual(mineY.yDomain, siteY.yDomain, `${label}: yDomain`);
        }
      }
    }
  });
});

describe('exponential-decay: sliders match the website', () => {
  test('Dose: 10 to 1000, step 10 mg', () => {
    jsxSource.assertMatch(/label="Dose"[\s\S]{0,160}?min=\{10\} max=\{1000\} step=\{10\}/);
  });
  test('Infusion rate R₀: 1 to 200, step 1 mg/h', () => {
    jsxSource.assertMatch(/Infusion rate R₀[\s\S]{0,160}?min=\{1\} max=\{200\} step=\{1\}/);
  });
  test('Half-life t½: 0.5 to 72, step 0.5 h', () => {
    jsxSource.assertMatch(/Half-life t½[\s\S]{0,160}?min=\{0\.5\} max=\{72\} step=\{0\.5\}/);
  });
  test('Clearance CL: 0.1 to 50, step 0.1 L/h', () => {
    jsxSource.assertMatch(/Clearance CL[\s\S]{0,160}?min=\{0\.1\} max=\{50\} step=\{0\.1\}/);
  });
  test('Dosing interval τ: 1 to 48, step 1 h', () => {
    jsxSource.assertMatch(/Dosing interval τ[\s\S]{0,160}?min=\{1\} max=\{48\} step=\{1\}/);
  });
  test('Number of doses: 1 to MAX_DOSES, step 1', () => {
    jsxSource.assertMatch(/Number of doses[\s\S]{0,160}?min=\{1\} max=\{MAX_DOSES\} step=\{1\}/);
  });
  test('Infusion runs for: 1 to 120, step 1 h', () => {
    jsxSource.assertMatch(/Infusion runs for[\s\S]{0,160}?min=\{1\} max=\{120\} step=\{1\}/);
  });
  test('Volume of distribution V: 1 to 100, step 1 L', () => {
    jsxSource.assertMatch(/Volume of distribution V[\s\S]{0,160}?min=\{1\} max=\{100\} step=\{1\}/);
  });
  test('Absorption rate kₐ: 0.05 to 5, step 0.05 /h', () => {
    jsxSource.assertMatch(/Absorption rate kₐ[\s\S]{0,160}?min=\{0\.05\} max=\{5\} step=\{0\.05\}/);
  });
  test('Bioavailability F: 0.1 to 1, step 0.05', () => {
    jsxSource.assertMatch(/Bioavailability F[\s\S]{0,160}?min=\{0\.1\} max=\{1\} step=\{0\.05\}/);
  });
});

describe('exponential-decay: defaults match the website', () => {
  test('V = 10, ka = 1, F = 0.8, rate = 20, infusionHours = 36, levels = 8/1/2/7', () => {
    assert.equal(Number(jsxSource.match(/const \[V, setV\] = useState\(([^)]*)\)/)[1]), 10);
    assert.equal(Number(jsxSource.match(/const \[ka, setKa\] = useState\(([^)]*)\)/)[1]), 1);
    assert.equal(Number(jsxSource.match(/const \[F, setF\] = useState\(([^)]*)\)/)[1]), 0.8);
    assert.equal(Number(jsxSource.match(/const \[rate, setRate\] = useState\(([^)]*)\)/)[1]), 20);
    assert.equal(Number(jsxSource.match(/const \[infusionHours, setInfusionHours\] = useState\(([^)]*)\)/)[1]), 36);
    jsxSource.assertMatch(/useState\(\{ c1: '8', t1: '1', c2: '2', t2: '7' \}\)/);
  });
});

describe('the sibling widgets: the registry wrappers fix the same props as the website', () => {
  // The website places these very wrappers now (frontend/src/components/
  // widgets/native/index.js). Its own wrappers, which they replaced, fixed
  // exactly the props asserted here (repeated-dosing: bolus, t½ 12, τ 8,
  // keep dosing, band; iv-infusion: infusion; oral-absorption: oral, one
  // dose; semi-log-decay: bolus, one dose, t½ 3, log scale, two levels).
  const placed = (name, component) => {
    assert.match(indexSource, new RegExp(`'${name}': [A-Za-z]+,`));
    assert.match(nativeIndexSource, new RegExp(`name: '${name}',[\\s\\S]*?import\\('@/components/widgets/${component}'\\)\\.then\\(\\(m\\) => \\(\\{ default: m\\.${component} \\}\\)\\)`));
  };
  test('repeated-dosing', () => {
    placed('repeated-dosing', 'RepeatedDosingWidget');
    const wrapper = fs.readFileSync(path.join(WIDGETS_DIR, 'RepeatedDosingWidget.tsx'), 'utf8');
    assert.match(wrapper, /initialMode="bolus" initialHalfLife=\{12\} initialTau=\{8\}/);
    assert.match(wrapper, /initialKeepDosing initialBand/);
  });
  test('iv-infusion', () => {
    placed('iv-infusion', 'IvInfusionWidget');
    const wrapper = fs.readFileSync(path.join(WIDGETS_DIR, 'IvInfusionWidget.tsx'), 'utf8');
    assert.match(wrapper, /initialMode="infusion"/);
  });
  test('oral-absorption', () => {
    placed('oral-absorption', 'OralAbsorptionWidget');
    const wrapper = fs.readFileSync(path.join(WIDGETS_DIR, 'OralAbsorptionWidget.tsx'), 'utf8');
    assert.match(wrapper, /initialMode="oral" initialCount=\{1\}/);
  });
  test('semi-log-decay', () => {
    placed('semi-log-decay', 'SemiLogDecayWidget');
    const wrapper = fs.readFileSync(path.join(WIDGETS_DIR, 'SemiLogDecayWidget.tsx'), 'utf8');
    assert.match(wrapper, /initialMode="bolus" initialCount=\{1\} initialHalfLife=\{3\}/);
    assert.match(wrapper, /initialLog initialTwoLevels/);
  });
});
