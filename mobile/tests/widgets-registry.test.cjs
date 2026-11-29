// The article renderer's widget routing: a /widgets/<name> link is
// recognised (widgetPath.ts — no react-native import, so it can run here),
// and the registry (index.tsx) and Markdown.tsx are read as source (neither
// can be required under plain Node: both pull in react-native, which only
// loads inside the app) to confirm a name not in WIDGETS never reaches the
// AuthImage/picture path. And the website's registry
// (frontend/src/components/widgets/index.js), which draws these very
// components, places no name the app does not have.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MOBILE = path.join(__dirname, '..');
const WIDGETS_DIR = path.join(MOBILE, 'src', 'components', 'widgets');

describe('widget links: /widgets/<name> (src/components/widgets/widgetPath.ts)', () => {
  test('recognised whether or not the name is built yet', () => {
    const { widgetNameFor } = require('../src/components/widgets/widgetPath.ts');
    assert.equal(widgetNameFor('/widgets/area-function'), 'area-function');
    assert.equal(widgetNameFor('/widgets/area-function/'), 'area-function');
    assert.equal(widgetNameFor('/widgets/time-constant-curve'), 'time-constant-curve');
    assert.equal(widgetNameFor('/widgets/not-a-real-widget'), 'not-a-real-widget');
    assert.equal(widgetNameFor('/uploads/media/x.svg'), null);
    assert.equal(widgetNameFor('/widgets/'), null);
    assert.equal(widgetNameFor(''), null);
    assert.equal(widgetNameFor(null), null);
    assert.equal(widgetNameFor(undefined), null);
  });
});

// Neither index.tsx nor Markdown.tsx can be `require`d here: both import
// react-native (for the real component tree and for Text/View in the image
// rule), which only runs inside the app, not under plain Node. So the two
// invariants below are checked the way api-contract.test.cjs checks the
// app's requests against openapi.json: by reading the real source text.

describe('the widget registry (src/components/widgets/index.tsx)', () => {
  const source = fs.readFileSync(path.join(WIDGETS_DIR, 'index.tsx'), 'utf8');

  test("every name the website's widgets use is either built or absent — never a dead import", () => {
    // Everything the handoff lists as a widget a published article uses.
    // The first two batches (area-function, then secant-tangent,
    // derivative-plotter, derivative-plotter-second, find-e,
    // taylor-polynomial, riemann-sums and buffer-capacity) are built; the
    // third (euler-method, slope-field, exponential-decay, semi-log-decay,
    // iv-infusion, oral-absorption, repeated-dosing and infusion-rate)
    // joined them, and the fourth (laplace-alveoli, starling-curve,
    // time-constant-curve and time-constants) joined after that — every
    // name a published article uses is now built.
    const used = [
      'area-function', 'buffer-capacity', 'derivative-plotter', 'derivative-plotter-second',
      'find-e', 'secant-tangent', 'taylor-polynomial', 'riemann-sums', 'euler-method',
      'exponential-decay', 'iv-infusion', 'oral-absorption', 'repeated-dosing', 'semi-log-decay',
      'slope-field', 'time-constant-curve', 'infusion-rate', 'laplace-alveoli', 'starling-curve',
      'time-constants',
    ];
    const builtSoFar = [
      'area-function', 'buffer-capacity', 'derivative-plotter', 'derivative-plotter-second',
      'find-e', 'riemann-sums', 'secant-tangent', 'taylor-polynomial', 'euler-method', 'slope-field',
      'exponential-decay', 'semi-log-decay', 'iv-infusion', 'oral-absorption', 'repeated-dosing',
      'infusion-rate', 'laplace-alveoli', 'starling-curve', 'time-constant-curve', 'time-constants',
    ].sort();
    const built = new Set();
    const objectBody = /WIDGETS[^=]*=\s*{([\s\S]*?)^};/m.exec(source)[1];
    for (const m of objectBody.matchAll(/["']([a-z0-9-]+)["']\s*:/g)) built.add(m[1]);
    assert.deepEqual([...built].sort(), builtSoFar);
    for (const name of used) {
      if (!built.has(name)) assert.ok(true);
      else assert.ok(builtSoFar.includes(name), `${name} is in WIDGETS but isn't built in this batch`);
    }
  });
});

describe("the website's registry (frontend/src/components/widgets/index.js)", () => {
  test('places exactly the names the app has, each through the app\'s own component', () => {
    const app = fs.readFileSync(path.join(WIDGETS_DIR, 'index.tsx'), 'utf8');
    const site = fs.readFileSync(path.join(MOBILE, '..', 'frontend', 'src', 'components', 'widgets', 'index.js'), 'utf8');
    const names = (source) => [.../WIDGETS[^=]*=\s*{([\s\S]*?)^};?$/m.exec(source)[1].matchAll(/["']([a-z0-9-]+)["']\s*:/g)].map((m) => m[1]).sort();
    assert.deepEqual(names(site), names(app));
    // Every loader on the website imports from the app's widgets folder.
    const nativeIndex = fs.readFileSync(path.join(MOBILE, '..', 'frontend', 'src', 'components', 'widgets', 'native', 'index.js'), 'utf8');
    const loads = [...nativeIndex.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]);
    assert.ok(loads.length >= names(site).length - 1);
    for (const from of loads) assert.match(from, /^@\/components\/widgets\/[A-Za-z]+Widget$/);
    for (const from of loads) assert.ok(fs.existsSync(path.join(WIDGETS_DIR, `${from.split('/').pop()}.tsx`)), from);
  });
});

describe("the article renderer's widget branch (src/components/Markdown.tsx)", () => {
  const source = fs.readFileSync(path.join(MOBILE, 'src', 'components', 'Markdown.tsx'), 'utf8');

  test('a /widgets/ link is checked, and handled, before AuthImage is ever reached', () => {
    const imageRule = /image:\s*\(node: any\) => {([\s\S]*?)\n *},/.exec(source);
    assert.ok(imageRule, "the markdown `image` rule wasn't found in the shape this test expects");
    const body = imageRule[1];
    const widgetCheckAt = body.indexOf('widgetNameFor(src)');
    const authImageAt = body.indexOf('AuthImage');
    assert.ok(widgetCheckAt >= 0, 'the image rule never checks widgetNameFor(src)');
    assert.ok(authImageAt >= 0, 'the image rule no longer renders AuthImage — update this test if that moved');
    assert.ok(widgetCheckAt < authImageAt, 'the widget check must come before AuthImage, or a widget link could fall through to a picture request');
    // The not-built branch returns (a caption Text, or null) rather than
    // falling through to the code below it.
    const notBuilt = body.slice(widgetCheckAt, authImageAt);
    assert.match(notBuilt, /if \(!Widget\) return/, 'an unbuilt widget name must return early, not fall through to AuthImage');
  });
});
