// "Read the curve": one exponential, and a point a reader can move along it —
// the maths and fixed numbers, ported from the website's CurveReaderWidget
// (CurveReaderWidget.jsx, since deleted): the same curveAt, CURVE_PRESETS,
// SLIDERS, SPAN_TAU, round and tickLabel. Kept apart from the widget's drawing
// code (which imports react-native and react-native-svg, neither loadable
// under plain Node) so tests/widgets-time-constant-curve.test.cjs can import
// it directly.
export type CurveResult = {
  tau: number;
  full: number;
  volume: number;
  share: number;
  flow: number;
  startFlow: number;
};

export function curveAt({
  C, dP, R, t, emptying = false,
}: { C: number; dP: number; R: number; t: number; emptying?: boolean }): CurveResult {
  const tau = R * (C / 1000); // s
  const full = C * dP; // mL
  const left = Math.exp(-t / tau); // share of the gap (or of the breath) still to go
  const volume = emptying ? full * left : full * (1 - left);
  const gap = emptying ? volume : full - volume;
  return {
    tau, full, volume,
    share: 1 - left, // filled so far, or emptied so far
    flow: gap / tau, // mL/s: the slope of the curve here
    startFlow: full / tau, // = ΔP ÷ R, in mL/s
  };
}

export type CurvePresetValues = { C: number; dP: number; R: number };
export const CURVE_PRESETS: { name: string; values: CurvePresetValues }[] = [
  { name: "Guyton's adult lung (lungs alone)", values: { C: 200, dP: 1, R: 2.5 } }, // 200 mL, τ 0.5 s
  { name: "Ventilated child", values: { C: 10, dP: 15, R: 40 } }, // 150 mL, τ 0.4 s
  { name: "Stiff lung (RDS)", values: { C: 2, dP: 15, R: 50 } }, // 30 mL, τ 0.1 s
];

export const SLIDERS = [
  { key: "C", label: "Compliance C", unit: "mL/cm H₂O", min: 1, max: 250, step: 1 },
  { key: "dP", label: "Pressure step ΔP", unit: "cm H₂O", min: 1, max: 30, step: 1 },
  { key: "R", label: "Resistance R", unit: "cm H₂O/L/s", min: 0.5, max: 200, step: 0.5 },
] as const;

export const SPAN_TAU = 5;
export const round = (v: number, d = 0) => Number(v).toFixed(d);

/** The x-axis tick at k τ, in τ or in seconds (k = 0 is always "0"). */
export function tickLabel(k: number, tau: number, inSeconds: boolean): string {
  return k === 0 ? "0" : inSeconds ? `${round(k * tau, tau * SPAN_TAU < 3 ? 1 : 0)} s` : `${k}τ`;
}
