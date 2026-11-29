// The values AreaFunctionWidget opens on, and its sliders' ranges — exactly
// the website's AreaFunctionWidget.jsx's useState() defaults and its
// <input type="range"> bounds for a, x and h. Kept in their own file, apart
// from the widget's drawing code (which imports react-native and
// react-native-svg, neither loadable under plain Node), so
// tests/widgets-area-function.test.cjs can read them directly and check
// them against the numbers lifted from the website's own source.
export const DEFAULTS = { text: "x^2", a: 0, x: 2, h: 0.5 };
export const AX_STEP = 0.05;
export const H_RANGE = { min: 0.05, max: 1, step: 0.05 };
