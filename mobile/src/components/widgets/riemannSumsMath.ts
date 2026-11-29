// Riemann sums' numbers and fixed data, ported from the website's
// RiemannSumsWidget (RiemannSumsWidget.jsx, since deleted): the same METHODS,
// FIRST_ORDER, TYPED_WINDOW, windowFor and shrinkText. Kept apart from the
// widget's drawing code (which imports react-native and react-native-svg,
// neither loadable under plain Node) so tests/widgets-riemann-sums.test.cjs
// can import it directly.
import { PRESET_FUNCTIONS } from "../../shared/widgets/calculusModel";
import { fmt } from "../../shared/widgets/plotHelpers";

export type RiemannMethod = "left" | "right" | "midpoint" | "trapezoid";

export const METHODS: { key: RiemannMethod; label: string }[] = [
  { key: "left", label: "Left" },
  { key: "right", label: "Right" },
  { key: "midpoint", label: "Midpoint" },
  { key: "trapezoid", label: "Trapezoid" },
];
export const FIRST_ORDER = new Set<RiemannMethod>(["left", "right"]);
export const TYPED_WINDOW: [number, number] = [-10, 10];

/** The a/b slider limits for the function on show. */
export function windowFor(text: string): [number, number] {
  const preset = PRESET_FUNCTIONS.find((p) => p.expr === text);
  return preset ? preset.window || preset.range : TYPED_WINDOW;
}

/** "÷4.0", or words when the error is already nothing to divide. */
export function shrinkText(e1: number, e2: number): string {
  if (!Number.isFinite(e1) || !Number.isFinite(e2)) return "no ratio";
  if (e1 < 1e-11) return "exact already (to rounding) — f is a straight line here, or the errors cancel";
  if (e2 < 1e-13) return "exact to rounding at 2n";
  return `÷${fmt(e1 / e2, 1)}`;
}

/** The a/b sliders' step: finer (0.05) over a window of 8 or less, 0.1 over a wider one. */
export const sliderStepFor = (wLo: number, wHi: number) => (wHi - wLo <= 8 ? 0.05 : 0.1);
