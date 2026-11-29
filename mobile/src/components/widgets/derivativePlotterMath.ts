// "f and f′, together"'s numbers and fixed data, ported from the website's
// DerivativePlotterWidget (DerivativePlotterWidget.jsx, since deleted): the
// same DEFAULT_RANGE, MAX_SPAN, PLOTTER_PRESETS, clamp, readRange, pointStep
// and secondDerivativeVerdict. Kept apart from the widget's drawing code
// (which imports react-native and react-native-svg, neither loadable under
// plain Node) so tests/widgets-derivative-plotter.test.cjs can import it
// directly.
import { PRESET_FUNCTIONS } from "../../shared/widgets/calculusModel";

export const DEFAULT_RANGE: [number, number] = [-6, 6];
export const MAX_SPAN = 2000;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// The shared presets, plus three that exist to show this widget coping: a
// cubic with a maximum and a minimum for the second-derivative test, tan x
// for its asymptotes, and the cube root for an odd root and a vertical tangent.
export const PLOTTER_PRESETS = [
  ...PRESET_FUNCTIONS,
  { key: "cubic", label: "x³ − 3x", expr: "x^3 - 3x", range: [-2.5, 2.5] as [number, number] },
  { key: "tan", label: "tan x", expr: "tan(x)", range: [-4.5, 4.5] as [number, number] },
  { key: "cbrt", label: "∛x", expr: "x^(1/3)", range: [-3, 3] as [number, number] },
];

export type RangeRead = { range: [number, number]; error?: undefined } | { range?: undefined; error: string };

/** The x-window the two number fields describe, or an error to show. */
export function readRange(loText: string, hiText: string): RangeRead {
  const lo = Number(loText);
  const hi = Number(hiText);
  if (loText.trim() === "" || hiText.trim() === "" || !Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { error: "Type a number in both x-range fields." };
  }
  if (hi <= lo) return { error: "The right end of the x-range must be bigger than the left." };
  if (hi - lo > MAX_SPAN) return { error: `Keep the x-range under ${MAX_SPAN} wide.` };
  if (hi - lo < 0.01) return { error: "The x-range is too narrow to draw." };
  return { range: [lo, hi] };
}

/** The point slider's step: a round-ish fraction of the window, never finer than 0.001. */
export function pointStep(xMin: number, xMax: number): number {
  return Math.max(0.001, Number(((xMax - xMin) / 600).toPrecision(1)));
}

/** The second-derivative test, in words, at a point where f′ and f″ are known. */
export function secondDerivativeVerdict(fp: number, fpp: number): string | null {
  if (!Number.isFinite(fp)) return null;
  const flat = Math.abs(fp) < 0.01;
  if (!Number.isFinite(fpp)) return flat ? "f′ = 0 but f″ is undefined here: the test is silent" : null;
  if (flat) {
    if (fpp > 0.01) return "f′ = 0 and f″ > 0: a local minimum";
    if (fpp < -0.01) return "f′ = 0 and f″ < 0: a local maximum";
    return "f′ = 0 and f″ = 0: the test is silent — look at f′ either side";
  }
  const bend = fpp > 0.01 ? "f″ > 0: concave up, the slope is increasing"
    : fpp < -0.01 ? "f″ < 0: concave down, the slope is decreasing"
      : "f″ ≈ 0: no bend here (a possible inflection point)";
  return `f′ ≠ 0, so not a turning point; ${bend}`;
}
