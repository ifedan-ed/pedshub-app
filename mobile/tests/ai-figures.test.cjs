// Dr Ike's figures in AI Mode (src/lib/aiFigures.ts, components/AiFigures.tsx,
// src/app/(app)/ai.tsx): every figure an answer carries comes by link
// (pedshub-go docs/ai-mode.md "Figures") and is shown as the PNG the server
// made of it, whatever its form, loaded when it comes near the screen, light
// or dark by the colour scheme, in its own shape, its title as the caption,
// alt for a screen reader, and tapped to open full screen. Never the SVG:
// react-native-svg is not trusted with it.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { shownFigures, figureSource } = require('../src/lib/aiFigures.ts');
const { nearScreen } = require('../src/lib/nearScreen.ts');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SERVER = 'https://pedshub.com';
const link = (key, dark) => `/api/v1/ai/figures/${key}.png?${dark ? 'theme=dark&' : ''}e=1794376800&s=abc_DEF-1`;

//: As the API sends them (pedshub-go aifigures.Sent): both forms, links only.
const fixtures = [
  { key: 'a'.repeat(32), type: 'bar_chart', form: 'svg', title: 'Causes of a limp', alt: 'Transient synovitis is commonest.',
    width: 400, height: 220, png_url: link('a'.repeat(32)), png_dark_url: link('a'.repeat(32), true),
    svg_url: '/api/v1/ai/figures/' + 'a'.repeat(32) + '.svg?e=1&s=x', svg_dark_url: '/api/v1/ai/figures/' + 'a'.repeat(32) + '.svg?theme=dark&e=1&s=x' },
  { key: 'b'.repeat(32), type: 'mermaid', form: 'png', title: 'The urgent branch', alt: 'Fever and refusal to bear weight: aspirate.',
    width: 400, height: 300, png_url: link('b'.repeat(32)), png_dark_url: link('b'.repeat(32), true) },
];

test('every figure is shown from its PNG link, made whole, svg and png forms alike', () => {
  const shown = shownFigures(fixtures, SERVER);
  assert.equal(shown.length, fixtures.length);
  shown.forEach((s, i) => {
    const f = fixtures[i];
    assert.equal(s.key, f.key);
    assert.equal(s.light, SERVER + f.png_url);
    assert.equal(s.dark, SERVER + f.png_dark_url);
    assert.equal(s.title, f.title);
    assert.equal(s.alt, f.alt);
    assert.equal(s.aspect, f.width / f.height);
    assert.doesNotMatch(s.light + s.dark, /svg|data:/);
  });
});

test('light or dark by the colour scheme', () => {
  const [s] = shownFigures(fixtures, SERVER);
  assert.equal(figureSource(s, 'dark'), s.dark);
  assert.equal(figureSource(s, 'light'), s.light);
  assert.equal(figureSource(s, null), s.light);
  assert.equal(figureSource(s, undefined), s.light);
});

test('a message from before figures, a broken figure, or a link that is not the server\'s, shows nothing and never throws', () => {
  for (const raw of [undefined, null, 'x', 3, {}, [null], [{}], [{ png_url: '' }], [{ png: 'iVBORw0KGgo=' }],
    [{ png_url: 'https://elsewhere.example/x.png' }], [{ png_url: '/uploads/x.png' }], [{ svg_url: link('c'.repeat(32)) }]]) {
    assert.deepEqual(shownFigures(raw, SERVER), [], JSON.stringify(raw));
  }
});

test('a figure with no dark PNG keeps its light one; a figure with no shape gets one', () => {
  const [s] = shownFigures([{ title: 'T', alt: '', png_url: link('d'.repeat(32)), width: 0, height: 300 }], SERVER);
  assert.equal(s.dark, s.light);
  assert.equal(s.alt, 'T'); // the title says it when alt is empty
  assert.ok(s.aspect > 0 && Number.isFinite(s.aspect));
});

test('a picture is loaded once it is within a screen of the window, and not before', () => {
  const H = 800;
  assert.equal(nearScreen(100, 200, H), true); // on screen
  assert.equal(nearScreen(1500, 200, H), true); // the next screen down
  assert.equal(nearScreen(-900, 200, H), true); // just above
  assert.equal(nearScreen(2400, 200, H), false); // far below
  assert.equal(nearScreen(-2000, 200, H), false); // far above
  assert.equal(nearScreen(100, 0, H), false); // not laid out yet
});

test('the component: the link in an Image, once near the screen, in its shape, cached, alt, caption, tap to open', () => {
  const src = read('src/components/AiFigures.tsx');
  assert.match(src, /import \{ Image \} from "expo-image"/);
  assert.match(src, /shownFigures\(figures, serverUrl\(\)\)/);
  // The scheme comes from the theme (lib/theme useScheme), the one place that reads the phone's.
  assert.match(src, /useScheme\(\)/);
  assert.match(src, /<LazyFigure f=\{f\} src=\{figureSource\(f, scheme\)\} \/>/);
  assert.match(src, /const \[seen, look\] = useOnScreen\(box\)/);
  assert.match(src, /onLayout=\{look\} style=\{\[st\.picture, \{ aspectRatio: f\.aspect \}\]\}/);
  assert.match(src, /\{seen \? \(\s*<Image source=\{\{ uri: src \}\}[^>]*cachePolicy="disk"/);
  assert.match(src, /accessibilityLabel=\{f\.alt\}/);
  assert.match(src, /\{f\.title \? <Text style=\{st\.caption\}>\{f\.title\}<\/Text> : null\}/);
  assert.match(src, /<DrawnFigureViewer src=\{figureSource\(open, scheme\)\}/);
  // JS only: no SVG drawing, no web view.
  assert.doesNotMatch(src, /react-native-svg|WebView|SvgXml/);
  // The thread tells the figures when it scrolls.
  assert.match(read('src/app/(app)/ai.tsx'), /fieldInView\.onScroll\(e\); scrolled\(\);/);
});

test('the viewer shows a figure\'s picture through the same zoomable stage', () => {
  const src = read('src/components/Figure.tsx');
  assert.match(src, /export function DrawnFigureViewer/);
  assert.match(src, /const uri = figure\.src \|\| uploadUrl\(figure\.path, attemptId\) \|\| "";/);
  assert.match(src, /const vector = !figure\.src && isVector\(figure\.path\);/);
  assert.match(src, /<Stage key=\{src\} figure=\{figure\} given=\{aspect\}/);
});

test('an answer shows its figures under its text, kept with the message', () => {
  const src = read('src/app/(app)/ai.tsx');
  assert.match(src, /figures\?: AiFigure\[\]/);
  const answer = src.slice(src.indexOf('function Answer('), src.indexOf('function Thinking('));
  // The figures follow the text as a whole: after the finished answer's
  // Markdown, and after the blocks of one being written (they arrive while
  // it is written, lib/aiStream), never inside a block.
  assert.match(answer, /<Markdown size=\{15\.5\} cite=\{cite\}>\{marked\}<\/Markdown>\}\s*<AiFigures figures=\{m\.figures\} \/>/);
  // The message is kept as the server sent it: the figures come with it
  // (under the key of the answer that was being written, lib/aiStream).
  assert.match(src, /setMessages\(\(prev\) => \[\.\.\.prev, \{ \.\.\.res\.message, _key: liveKey \}\]\)/);
  assert.match(src, /setMessages\(d\.messages \|\| \[\]\)/);
});

test('no native change: app.json and the dependencies are as they were', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(!pkg.dependencies['react-native-webview']);
  assert.doesNotMatch(read('app.json'), /webview/i);
});
