// Draws the app's reading text (components/Markdown and what it uses) under
// plain Node, and records what would reach the phone's native views.
//
// React Native itself needs a phone, so `react-native` is a small stand-in
// here: Text, View and the rest are components that draw their children,
// StyleSheet's create and flatten work on plain objects, and Platform.OS is
// whatever a test sets. Everything above it is the real code: the markdown
// library, the app's rules, ReadingText and the rich text module's own
// JavaScript (modules/rich-text), down to the native text view it hands a
// paragraph to. That view is a recorder (`RichText`, Expo's
// requireNativeView stood in for): each of its runs is recorded with the
// size, ink and background the native side draws it in (`style`, as a text
// style would say them: colours back as numbers, ARGB) and, for a link, a
// press that calls the view's onLinkPress as a tap or a screen reader would.
// React Native's Text records its strings too, with the style a Text run
// inherits from the Text around it (the browser, and text that is not
// selectable).
//
// The screen is drawn once with react-dom/server: hooks and contexts work,
// effects don't run (nothing here needs them).
require('./ts-hook.cjs');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const React = require('react');

// The components are .tsx: compiled as they load, as ts-hook does .ts.
require.extensions['.tsx'] = (module, filename) => {
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  });
  module._compile(out.outputText, filename);
};

// The markdown library ships its components with JSX left in its .js files
// (Metro compiles them in the app): compiled here the same way.
const loadJs = require.extensions['.js'];
require.extensions['.js'] = (module, filename) => {
  if (!filename.includes(`${path.sep}@ronradtke${path.sep}react-native-markdown-display${path.sep}`)) return loadJs(module, filename);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename.replace(/\.js$/, '.jsx'),
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, allowJs: true },
  });
  module._compile(out.outputText, filename);
};

/** What the last draw sent: `paragraphs` (each native text view's paragraph), `runs` (their runs), `texts` (React Native Text strings), `boxes` (every view, with its props). */
const seen = { paragraphs: [], runs: [], texts: [], boxes: [] };

const flatten = (style) => {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  return style;
};

// The Text style around a React Native Text run.
const TextStyle = React.createContext(null);

const kids = (children) => React.createElement(React.Fragment, null, children);

/** A view: drawn as its children. (A box inside a selectable block never
 * gets here: the block reads its children as runs and throws at one.) */
const box = (name) => function Box({ children, ...props }) {
  seen.boxes.push({ name, props });
  return kids(typeof children === 'function' ? children({ pressed: false }) : children);
};

/** React Native's Text: its strings recorded with the style, link and press they have from the Text around them. */
function Text({ style, children, accessibilityRole, onPress, selectable }) {
  const outer = React.useContext(TextStyle) || { style: {}, role: undefined, onPress: undefined, block: false };
  const own = {
    style: { ...outer.style, ...flatten(style) },
    role: accessibilityRole || outer.role,
    onPress: onPress || outer.onPress,
    // In a selectable block (Markdown's textgroup) or not (a list's bullet, a table's cell).
    block: outer.block || selectable === true,
  };
  for (const c of React.Children.toArray(children)) {
    if (typeof c === 'string' || typeof c === 'number') seen.texts.push({ text: String(c), ...own });
  }
  return React.createElement(TextStyle.Provider, { value: own }, children);
}

const Platform = { OS: 'ios', select: (o) => (Platform.OS in o ? o[Platform.OS] : o.default) };

/** React Native's processColor for the colours the app writes (#rgb,
 * #rrggbb, #rrggbbaa, rgb(), rgba(), "transparent"): unsigned ARGB. */
function processColor(c) {
  if (typeof c === 'number') return c;
  const s = String(c).trim().toLowerCase();
  if (s === 'transparent') return 0;
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return parseInt('ff' + [...m[1]].map((x) => x + x).join(''), 16) >>> 0;
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return parseInt((m[2] || 'ff') + m[1], 16) >>> 0;
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (m) return (((Math.round((m[4] === undefined ? 1 : Number(m[4])) * 255) << 24) | (+m[1] << 16) | (+m[2] << 8) | +m[3]) >>> 0);
  return null;
}
const reactNative = {
  Platform,
  Text,
  View: box('View'),
  ScrollView: box('ScrollView'),
  Pressable: box('Pressable'),
  TouchableOpacity: box('TouchableOpacity'),
  Image: box('Image'),
  TextInput: box('TextInput'),
  StyleSheet: { create: (s) => s, flatten, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {} },
  Linking: { openURL: async () => {} },
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove() {} }),
  },
  useColorScheme: () => 'light',
  Appearance: { getColorScheme: () => 'light', addChangeListener: () => ({ remove() {} }) },
  Dimensions: { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  processColor,
  findNodeHandle: () => null,
};

// The native text view (modules/rich-text), on both phones.
function RichText({ paragraph, selectable, header, onLinkPress, testID, style }) {
  seen.paragraphs.push({ paragraph, selectable, header, testID, style: flatten(style) });
  for (const r of paragraph.runs) {
    seen.runs.push({
      text: r.text, kind: r.kind, testID,
      style: { fontSize: r.size, color: r.color, backgroundColor: r.background, fontWeight: r.weight, underline: r.underline },
      onPress: r.link && onLinkPress ? () => onLinkPress({ nativeEvent: { id: r.link } }) : undefined,
    });
  }
  return null;
}

const stubs = {
  'react-native': reactNative,
  'react-native-fit-image': box('FitImage'),
  '@react-native-vector-icons/material-design-icons': box('Icon'),
  'expo-router': { router: { push() {} }, Link: box('Link') },
  expo: { requireNativeView: (name) => { if (name !== 'RichText') throw new Error(`no native view ${name}`); return RichText; } },
};
// The app's own pictures, widgets and fades are drawn outside the blocks and need a phone.
const appStubs = { Figure: { AuthImage: box('AuthImage') }, widgets: { widgetFor: () => null, widgetNameFor: () => null }, FadeIn: { FadeIn: box('FadeIn') } };

const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (stubs[request]) return stubs[request];
  const app = /^\.\/(Figure|widgets|FadeIn)$/.exec(request);
  if (app && parent && parent.filename.includes(`${path.sep}components${path.sep}`)) return appStubs[app[1]];
  return load.call(this, request, parent, isMain);
};

const { renderToStaticMarkup } = require('react-dom/server');
const { Markdown } = require('../src/components/Markdown.tsx');
const { CITE_SCHEME } = require('../src/components/AiCite.tsx');

/**
 * Draws a Markdown text as the given platform would and gives what reached
 * the native views: { paragraphs, runs, texts, boxes }.
 */
function drawMarkdown(markdown, { os = 'ios', ...props } = {}) {
  Platform.OS = os;
  seen.paragraphs = []; seen.runs = []; seen.texts = []; seen.boxes = [];
  renderToStaticMarkup(React.createElement(Markdown, { size: 16, ...props }, markdown));
  return { ...seen };
}

module.exports = { drawMarkdown, CITE_SCHEME };
