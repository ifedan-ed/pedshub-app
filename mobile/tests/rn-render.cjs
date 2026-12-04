// Draws the app's reading text (components/Markdown and what it uses) under
// plain Node, and records what would reach the phone's native views.
//
// React Native itself needs a phone, so `react-native` is a small stand-in
// here: Text, View and the rest are components that draw their children,
// StyleSheet's create and flatten work on plain objects, and Platform.OS is
// whatever a test sets. Everything above it is the real code: the markdown
// library, the app's rules, ReadingText and the iPhone text view's own
// JavaScript (@bsky.app/react-native-uitextview), down to the two native
// views it hands its runs to. Those two are recorders:
// - the text view (`RNUITextView`): a block on the iPhone;
// - its run (`RNUITextViewChild`): one string with the style the native
//   side draws it in. Its fontSize goes to the phone as given, and a run
//   without one is drawn at size 0 (the native prop's default).
// React Native's Text records its strings too, with the style a Text run
// inherits from the Text around it (Android and the browser).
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

/** What the last draw sent: `runs` (text view runs), `texts` (React Native Text strings), `misplaced` (a box inside a text view), `boxes` (every view, with its props). */
const seen = { runs: [], texts: [], misplaced: [], boxes: [] };

const flatten = (style) => {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  return style;
};

// Inside a text view (the iPhone's block), and the Text style around a
// React Native Text run.
const InTextView = React.createContext(false);
const TextStyle = React.createContext(null);

const kids = (children) => React.createElement(React.Fragment, null, children);

/** A view: drawn as its children. Inside a text view it is a box in the line, which the text view can't select or tap. */
const box = (name) => function Box({ children, ...props }) {
  if (React.useContext(InTextView)) seen.misplaced.push(name);
  seen.boxes.push({ name, props });
  return kids(typeof children === 'function' ? children({ pressed: false }) : children);
};

/** React Native's Text: its strings recorded with the style, link and press they have from the Text around them. */
function Text({ style, children, accessibilityRole, onPress, selectable }) {
  if (React.useContext(InTextView)) seen.misplaced.push('Text');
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

const reader = { on: false, listeners: [] };
const Platform = { OS: 'ios', select: (o) => (Platform.OS in o ? o[Platform.OS] : o.default) };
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
    isScreenReaderEnabled: () => Promise.resolve(reader.on),
    isReduceMotionEnabled: () => Promise.resolve(false),
    addEventListener: (name, fn) => { if (name === 'screenReaderChanged') reader.listeners.push(fn); return { remove() {} }; },
  },
  useColorScheme: () => 'light',
  Appearance: { getColorScheme: () => 'light', addChangeListener: () => ({ remove() {} }) },
  Dimensions: { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) },
  findNodeHandle: () => null,
};

// The iPhone text view's two native views.
function RNUITextView({ children }) {
  return React.createElement(InTextView.Provider, { value: true }, children);
}
function RNUITextViewChild({ text, style, onPress, testID }) {
  seen.runs.push({ text, style: style || {}, onPress, testID });
  return text;
}

const stubs = {
  'react-native': reactNative,
  'react-native-fit-image': box('FitImage'),
  '@react-native-vector-icons/material-design-icons': box('Icon'),
  'expo-router': { router: { push() {} }, Link: box('Link') },
};
// The app's own pictures, widgets and fades are drawn outside the blocks and need a phone.
const appStubs = { Figure: { AuthImage: box('AuthImage') }, widgets: { widgetFor: () => null, widgetNameFor: () => null }, FadeIn: { FadeIn: box('FadeIn') } };

const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (stubs[request]) return stubs[request];
  if (/RNUITextViewNativeComponent$/.test(request)) return { __esModule: true, default: RNUITextView };
  if (/RNUITextViewChildNativeComponent$/.test(request)) return { __esModule: true, default: RNUITextViewChild };
  const app = /^\.\/(Figure|widgets|FadeIn)$/.exec(request);
  if (app && parent && parent.filename.includes(`${path.sep}components${path.sep}`)) return appStubs[app[1]];
  return load.call(this, request, parent, isMain);
};

const { renderToStaticMarkup } = require('react-dom/server');
const { Markdown } = require('../src/components/Markdown.tsx');
const { CITE_SCHEME } = require('../src/components/AiCite.tsx');

/**
 * Draws a Markdown text as the given platform would and gives what reached
 * the native views: { runs, texts, misplaced, boxes }.
 * `screenReader`: as if VoiceOver were on (the phone has answered).
 */
function drawMarkdown(markdown, { os = 'ios', screenReader = false, ...props } = {}) {
  Platform.OS = os;
  reader.on = screenReader;
  for (const fn of reader.listeners) fn(screenReader);
  seen.runs = []; seen.texts = []; seen.misplaced = []; seen.boxes = [];
  renderToStaticMarkup(React.createElement(Markdown, { size: 16, ...props }, markdown));
  return { ...seen };
}

module.exports = { drawMarkdown, CITE_SCHEME };
