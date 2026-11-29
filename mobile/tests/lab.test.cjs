// The cardiology lab in the app: the website's drawer and data
// (../frontend/src/lab, bundled through metro.config.js) turned into
// react-native-svg elements (src/lib/lab/drawing.ts), for every heart the
// explorer lists; the kit's file naming; and the library's Labs list, whose
// every lab must have a screen here. The operations, models, ECG and cases
// are in tests/lab-parts.test.cjs.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const KIT = path.join(__dirname, '..', '..', 'frontend', 'src', 'lab', 'cardiology', 'kit');
const { ALL_LAYERS, LIGHT, buildHeart, resolveLesion } = require('@lab/heart');
const { svgNodes, FADED, TAGS } = require('../src/lib/lab/drawing.ts');
const { byStem, stem } = require('../src/lib/lab/kitFiles.ts');

const lesionDir = path.join(KIT, 'lesions');
const lesions = byStem(fs.readdirSync(lesionDir).filter((f) => f.endsWith('.json')).map((f) => `./${f}`),
  (k) => JSON.parse(fs.readFileSync(path.join(lesionDir, k), 'utf8')));
const geometry = JSON.parse(fs.readFileSync(path.join(KIT, 'geometry.json'), 'utf8'));
const { groups } = JSON.parse(fs.readFileSync(path.join(KIT, 'index.json'), 'utf8'));
const draw = (name) => buildHeart(resolveLesion(name, (n) => lesions[n]), geometry);

describe('every listed heart draws in the app', () => {
  const names = groups.flatMap((g) => g.entries.map((e) => e.lesion));
  test('the index lists hearts', () => assert.ok(names.length > 50, `only ${names.length}`));
  for (const name of names) {
    test(name, () => {
      const drawing = draw(name);
      // svgNodes throws on a tag or attribute it does not map.
      const nodes = svgNodes(drawing, LIGHT, ALL_LAYERS);
      assert.equal(nodes.length, drawing.elements.length);
      for (const n of nodes) {
        assert.ok(TAGS.includes(n.tag));
        // Every colour is a colour, never a token left for a theme to fill.
        for (const k of ['fill', 'stroke']) {
          if (k in n.props) assert.match(String(n.props[k]), /^(#[0-9a-f]{3,8}|none|white|black)$/i, `${name}: ${k}=${n.props[k]}`);
        }
      }
      // A tap always lands on a part the card can describe. (Not every part
      // is drawn: some features are only in the list under the heart.)
      const parts = new Set(drawing.parts.map((p) => p.id));
      for (const n of nodes) if (n.part) assert.ok(parts.has(n.part), `${name}: ${n.part} is not a part`);
    });
  }
});

describe('svgNodes', () => {
  const drawing = draw('normal');

  test('numbers are numbers and dashes a list', () => {
    const nodes = svgNodes(drawing, LIGHT, ALL_LAYERS);
    const rect = nodes.find((n) => n.tag === 'rect');
    assert.equal(typeof rect.props.x, 'number');
    const text = nodes.find((n) => n.tag === 'text');
    assert.equal(typeof text.props.fontSize, 'number');
    assert.equal(typeof text.text, 'string');
  });

  test('the switches leave out what they turn off, as on the website', () => {
    const all = svgNodes(drawing, LIGHT, ALL_LAYERS).length;
    const roles = (role) => drawing.elements.filter((e) => e.role === role).length;
    for (const [key, role] of [['arrows', 'arrow'], ['names', 'name'], ['sats', 'sat'], ['pressures', 'pressure']]) {
      assert.ok(roles(role) > 0, role);
      assert.equal(svgNodes(drawing, LIGHT, { ...ALL_LAYERS, [key]: false }).length, all - roles(role), key);
    }
  });

  test('a selection fades every other part and nothing that is not a part', () => {
    const keep = [drawing.parts[0].id];
    for (const n of svgNodes(drawing, LIGHT, ALL_LAYERS, keep)) {
      if (n.part && !keep.includes(n.part)) assert.equal(n.props.opacity, FADED);
      else assert.equal(n.props.opacity, undefined);
    }
    assert.ok(svgNodes(drawing, LIGHT, ALL_LAYERS).every((n) => n.props.opacity === undefined));
  });

  test('an element the app cannot draw is an error, not a blank', () => {
    const odd = { ...drawing, elements: [{ layer: 'front', tag: 'ellipse', attrs: [] }] };
    assert.throws(() => svgNodes(odd, LIGHT, ALL_LAYERS), /ellipse/);
    const attr = { ...drawing, elements: [{ layer: 'front', tag: 'rect', attrs: [['filter', 'url(#x)']] }] };
    assert.throws(() => svgNodes(attr, LIGHT, ALL_LAYERS), /filter/);
  });
});

describe('the kit files', () => {
  test('named by stem', () => assert.equal(stem('./126-band.json'), '126-band'));
  test('two files with one name is an error', () => {
    assert.throws(() => byStem(['./a.json', 'sub/a.json'], () => 1), /two kit files are called a/);
  });
});

describe('the library\'s Labs list', () => {
  const { LABS_SHELF } = require('@lab/labs');
  test('every lab opens a screen the app has, at the website\'s address', () => {
    assert.ok(LABS_SHELF.items.length > 0);
    for (const lab of LABS_SHELF.items) {
      // expo-router: /lab/x is lab/x.tsx or lab/x/index.tsx.
      const base = path.join(__dirname, '..', 'src', 'app', '(app)', lab.to.replace(/^\//, ''));
      assert.ok(fs.existsSync(`${base}.tsx`) || fs.existsSync(path.join(base, 'index.tsx')), `${lab.name}: no screen for ${lab.to}`);
    }
  });
});
