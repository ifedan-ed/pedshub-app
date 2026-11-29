// area-function parity: the app's own maths (src/components/widgets/
// areaFunctionMath.ts and areaFunctionDefaults.ts) run beside the website's
// own code for the same slider positions, and must give the same numbers.
//
// The website's numbers come from its real source — AreaFunctionWidget.jsx
// — not a hand-typed copy of its formulas: slopeOfArea is a plain exported
// function (no JSX, so it is lifted and run as-is), and the `here`
// calculation lives inside a useMemo the component never exports, so it is
// lifted out the same way (liftFunction, tests/liftSource.cjs) and run with
// its free variables (compiled, aPos, x, h, rMin, rMax, DELTA, slopeOfArea,
// areaUnder) passed in explicitly. Neither AreaFunctionWidget.jsx nor
// AreaFunctionWidget.tsx can be `require`d here — the .jsx has real JSX
// syntax Node can't parse, and the .tsx imports react-native — so this is
// the same source-lifting `webFunction` already does in parity.test.cjs,
// generalised from `const name = ...` to a named function declaration.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { liftFunction, siteSource } = require('./liftSource.cjs');

const jsxSource = siteSource('AreaFunctionWidget.jsx');

const app = require('../src/components/widgets/areaFunctionMath.ts');
const { DEFAULTS, AX_STEP, H_RANGE } = require('../src/components/widgets/areaFunctionDefaults.ts');
const { areaUnder, compile, PRESET_FUNCTIONS } = require('../src/shared/widgets/calculusModel.js');

describe('area-function: defaults and slider bounds match the website', () => {
  test('useState() defaults', () => {
    const text = /useState\('([^']*)'\)/.exec(jsxSource.match(/const \[text, setText\] = useState\([^)]*\)/)[0])[1];
    const a = Number(jsxSource.match(/const \[a, setA\] = useState\(([^)]*)\)/)[1]);
    const xPos = Number(jsxSource.match(/const \[xPos, setXPos\] = useState\(([^)]*)\)/)[1]);
    const h = Number(jsxSource.match(/const \[h, setH\] = useState\(([^)]*)\)/)[1]);
    assert.deepEqual({ text, a, x: xPos, h }, DEFAULTS);
  });

  test('a and x sliders: step 0.05, range [rMin, rMax] (DEFAULT_RANGE for a typed function)', () => {
    jsxSource.assertMatch(/Start, a[\s\S]{0,200}?step=\{0\.05\}/);
    jsxSource.assertMatch(/>x<[\s\S]{0,200}?step=\{0\.05\}/);
    assert.equal(AX_STEP, 0.05);
    const defaultRange = jsxSource.match(/const DEFAULT_RANGE = \[(-?\d+), (-?\d+)\]/).slice(1, 3).map(Number);
    assert.deepEqual(defaultRange, app.DEFAULT_RANGE);
  });

  test('h slider: 0.05 to 1, step 0.05', () => {
    const m = jsxSource.match(/Strip width h[\s\S]{0,260}?min=\{([\d.]+)\} max=\{(\d+)\} step=\{([\d.]+)\}/);
    assert.ok(m, "the h slider's min/max/step weren't found in the shape this test expects");
    assert.deepEqual({ min: Number(m[1]), max: Number(m[2]), step: Number(m[3]) }, H_RANGE);
  });

  test('DELTA (the central-difference step for the measured slope)', () => {
    const delta = Number(jsxSource.match(/const DELTA = ([\d.]+)/)[1]);
    assert.equal(delta, app.DELTA);
  });
});

describe('area-function: rangeFor, slopeOfArea and the whole `here` readout match the website', () => {
  const siteSlopeOfArea = liftFunction(
    jsxSource,
    'export function slopeOfArea(fn, a, x, delta = DELTA) {',
    ['fn', 'a', 'x', 'delta', 'areaUnder']
  );
  const siteHere = liftFunction(
    jsxSource,
    'const here = useMemo(() => {',
    ['compiled', 'aPos', 'x', 'h', 'rMin', 'rMax', 'DELTA', 'slopeOfArea', 'areaUnder']
  );

  test('slopeOfArea agrees for every preset, at several points and deltas', () => {
    for (const preset of PRESET_FUNCTIONS) {
      const { fn } = compile(preset.expr);
      const [lo, hi] = preset.range;
      for (const frac of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const x = lo + frac * (hi - lo);
        for (const delta of [0.001, 1e-6]) {
          const site = siteSlopeOfArea(fn, lo, x, delta, areaUnder);
          const mine = app.slopeOfArea(fn, lo, x, delta);
          assert.equal(mine, site, `slopeOfArea(${preset.expr}, a=${lo}, x=${x}, delta=${delta})`);
        }
      }
    }
  });

  // A grid of (text, a, x, h) scenarios covering every preset's own range —
  // not random, so a failure here always reproduces the same way.
  function scenarios() {
    const out = [];
    for (const preset of PRESET_FUNCTIONS) {
      const [lo, hi] = preset.range;
      const mid = (lo + hi) / 2;
      const span = hi - lo;
      for (const a of [lo, mid]) {
        for (const x of [mid, hi - span * 0.1]) {
          if (Math.abs(x - a) < 1e-9) continue;
          for (const h of [0.05, 0.5, Math.min(1, span * 0.2)]) {
            out.push({ text: preset.expr, a, x, h, rMin: lo, rMax: hi });
          }
        }
      }
    }
    // The widget's own default scenario, exactly.
    const [rMin, rMax] = app.rangeFor(DEFAULTS.text);
    out.push({ text: DEFAULTS.text, a: DEFAULTS.a, x: DEFAULTS.x, h: DEFAULTS.h, rMin, rMax });
    return out;
  }

  // `here`'s own source calls `slopeOfArea(fn, aPos, x)` with no delta or
  // areaUnder — it relies on the default parameter and the closure-imported
  // areaUnder that only exist inside AreaFunctionWidget.jsx. new Function
  // has no closure, so this binds both exactly as that default and that
  // import would.
  const slopeOfAreaAsClosed = (fn, a, x) => siteSlopeOfArea(fn, a, x, app.DELTA, areaUnder);

  test('computeHere matches the website\'s `here`, field by field, number by number', () => {
    let ran = 0;
    for (const { text, a, x, h, rMin, rMax } of scenarios()) {
      const { fn } = compile(text);
      const compiled = { fn, error: null };
      const site = siteHere(compiled, a, x, h, rMin, rMax, app.DELTA, slopeOfAreaAsClosed, areaUnder);
      const mine = app.computeHere(fn, a, x, h, rMin, rMax);
      const label = `${text}, a=${a}, x=${x}, h=${h}`;

      for (const key of ['fx', 'Ax', 'Axh', 'strip', 'Aplus', 'Aminus', 'fxh', 'rect', 'ratio', 'slope']) {
        assert.equal(mine[key], site[key], `${label}: ${key}`);
      }
      for (const key of ['strips4', ...site.moreStrips.map((_, i) => `moreStrips[${i}]`)]) {
        const [siteM, mineM] = key === 'strips4' ? [site.strips4, mine.strips4] : (() => {
          const i = Number(key.match(/\d+/)[0]);
          return [site.moreStrips[i], mine.moreStrips[i]];
        })();
        assert.equal(mineM.n, siteM.n, `${label}: ${key}.n`);
        assert.equal(mineM.w, siteM.w, `${label}: ${key}.w`);
        assert.equal(mineM.total, siteM.total, `${label}: ${key}.total`);
        assert.equal(mineM.rows.length, siteM.rows.length, `${label}: ${key}.rows.length`);
        for (let i = 0; i < siteM.rows.length; i += 1) {
          assert.deepEqual(mineM.rows[i], siteM.rows[i], `${label}: ${key}.rows[${i}]`);
        }
      }
      assert.equal(mine.elsewhere.length, site.elsewhere.length, `${label}: elsewhere.length`);
      for (let i = 0; i < site.elsewhere.length; i += 1) {
        assert.deepEqual(mine.elsewhere[i], site.elsewhere[i], `${label}: elsewhere[${i}]`);
      }
      assert.equal(mine.shrink.length, site.shrink.length, `${label}: shrink.length`);
      for (let i = 0; i < site.shrink.length; i += 1) {
        assert.deepEqual(mine.shrink[i], site.shrink[i], `${label}: shrink[${i}]`);
      }
      ran += 1;
    }
    assert.ok(ran >= PRESET_FUNCTIONS.length, `too few scenarios ran (${ran})`);
  });

  test('rangeFor: a preset opens on its own range; a typed expression opens on DEFAULT_RANGE', () => {
    for (const preset of PRESET_FUNCTIONS) assert.deepEqual(app.rangeFor(preset.expr), preset.range);
    assert.deepEqual(app.rangeFor('x^2 + 1'), app.DEFAULT_RANGE);
  });
});

describe('area-function: tick labels on both plots come from the shared, synced axisTicks', () => {
  // Byte-for-byte parity for axisTicks.js itself is widgets-sync.test.cjs's
  // job. What matters here is that the native PlotAxes draws its ticks by
  // calling that same shared function rather than a hand-rolled one — so a
  // tick label on the phone is, structurally, guaranteed to be whatever the
  // website's own axisTicks says, not a second implementation that could
  // silently drift from it.
  const plotAxesSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'PlotAxes.tsx'), 'utf8');

  test('PlotAxes imports axisTicks from the synced shared copy, and calls it for both axes', () => {
    assert.match(plotAxesSource, /import\s*{\s*axisTicks\s*}\s*from\s*["']@\/shared\/widgets\/axisTicks["']/);
    assert.match(plotAxesSource, /axisTicks\(xMin, xMax, xCount\)/);
    assert.match(plotAxesSource, /axisTicks\(yLo, yHi, yCount\)/);
  });

  test('and it is the same axisTicks AreaFunctionWidget hands it xDomain/yDomain to draw', () => {
    const widgetSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'widgets', 'AreaFunctionWidget.tsx'), 'utf8');
    assert.match(widgetSource, /<PlotAxes xDomain={\[rMin, rMax\]} yDomain={\[fLo, fHi\]}/);
    assert.match(widgetSource, /<PlotAxes xDomain={\[rMin, rMax\]} yDomain={\[aLo, aHi\]}/);
  });
});
