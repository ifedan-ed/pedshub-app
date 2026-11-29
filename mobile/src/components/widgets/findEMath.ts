// Find e's number and fixed data, ported from the website's FindEWidget
// (FindEWidget.jsx, since deleted): the same H_SMALL, X_RANGE and slopeAtZero.
// Kept apart from the widget's drawing code (which imports react-native and
// react-native-svg, neither loadable under plain Node) so
// tests/widgets-find-e.test.cjs can import it directly.
export const H_SMALL = 1e-4;
export const X_RANGE: [number, number] = [-2, 2];

/** The slope of bˣ at x = 0 as a plain difference quotient. */
export const slopeAtZero = (b: number, h: number = H_SMALL) => (b ** h - 1) / h;
