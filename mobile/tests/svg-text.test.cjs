// The words in a drawing (src/lib/svgText.ts): react-native-svg's parser keeps
// "&amp;" as written, so the Long QT figure read "Macrolides &amp;
// antimicrobials" on the phone (2026-11-28 walkthrough). decodeText runs on
// the parsed tree, as the parser's middleware (components/Picture svgTree).
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { decodeEntities, decodeText } = require('../src/lib/svgText.ts');

test('the five XML names and numeric references are undone', () => {
  assert.equal(decodeEntities('Macrolides &amp; antimicrobials'), 'Macrolides & antimicrobials');
  assert.equal(decodeEntities('QTc &gt; 470 ms &amp;&amp; &lt;12 y'), 'QTc > 470 ms && <12 y');
  assert.equal(decodeEntities('&quot;R-on-T&quot; &apos;beat&apos;'), '"R-on-T" \'beat\'');
  assert.equal(decodeEntities('&#8805; 500 ms, &#x2264; 2'), '≥ 500 ms, ≤ 2');
});

test('each escape is undone once: "&amp;lt;" is the text "&lt;"', () => {
  assert.equal(decodeEntities('&amp;lt;'), '&lt;');
});

test('unknown names, broken references and bare ampersands stay as written', () => {
  assert.equal(decodeEntities('&nbsp; &#0; &#xZZ; a & b'), '&nbsp; &#0; &#xZZ; a & b');
  assert.equal(decodeEntities('no escapes'), 'no escapes');
});

// A tree as react-native-svg's parse hands it to a middleware: tags, props,
// children that are trees or strings.
const node = (tag, children, props = {}) => ({ tag, props, children, parent: null });

test('every text node in the tree is decoded; style bodies and attributes are not', () => {
  const tspan = node('tspan', ['&#8805; 470']);
  const style = node('style', ['.a{content:"&amp;"}']);
  const text = node('text', ['Macrolides &amp;', tspan], { 'aria-label': 'A &amp; B' });
  const root = node('svg', [style, node('g', [text])]);
  assert.equal(decodeText(root), root);
  assert.deepEqual(text.children[0], 'Macrolides &');
  assert.equal(tspan.children[0], '≥ 470');
  assert.equal(style.children[0], '.a{content:"&amp;"}');
  assert.equal(text.props['aria-label'], 'A &amp; B');
});

test('every drawing is drawn through svgTree, which decodes the text', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const picture = read('src/components/Picture.tsx');
  assert.match(picture, /parse\(drawn, \(ast\) => decodeText\(styled \? inlineStyles\(ast\) : ast\)\)/);
  assert.match(picture, /<SvgAst ast=\{ast\} override=\{\{ width, height \}\} \/>/);
  // No drawing from the server is handed to SvgXml or SvgCss, which parse
  // without the middleware (components/Icon draws the app's own icons).
  const walk = (dir) => fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of walk('src').filter((f) => f.endsWith('.tsx') && !f.endsWith('/Icon.tsx'))) {
    assert.doesNotMatch(read(file), /<Svg(Xml|Css)\b/, file);
  }
});
