// Taylor polynomials' numbers and fixed data, ported from the website's
// TaylorWidget (TaylorWidget.jsx, since deleted): the same TAYLOR_PRESETS,
// TYPED, MAX_ORDER, ORDER_NAMES, clamp, subscript, step formulas and
// polynomialText. Kept apart from the widget's drawing code (which imports
// react-native and react-native-svg, neither loadable under plain Node) so
// tests/widgets-taylor-polynomial.test.cjs can import it directly.
import { fmtSig, superscript } from "../../shared/widgets/plotHelpers";

export type TaylorPreset = { key: string; label: string; expr: string; window: [number, number]; aRange: [number, number]; a: number; x: number };

export const TAYLOR_PRESETS: TaylorPreset[] = [
  { key: "exp", label: "eˣ", expr: "exp(x)", window: [-3, 3], aRange: [-2, 2], a: 0, x: 1.5 },
  { key: "sin", label: "sin x", expr: "sin(x)", window: [-7, 7], aRange: [-5, 5], a: 0, x: 2 },
  { key: "cos", label: "cos x", expr: "cos(x)", window: [-7, 7], aRange: [-5, 5], a: 0, x: 2 },
  { key: "sqrt", label: "√x", expr: "sqrt(x)", window: [0, 10], aRange: [0.5, 9], a: 4, x: 6 },
  { key: "ln", label: "ln x", expr: "ln(x)", window: [0.02, 4], aRange: [0.3, 3.5], a: 1, x: 2 },
  { key: "poiseuille", label: "1/r⁴ (Poiseuille)", expr: "1/x^4", window: [0.55, 1.6], aRange: [0.7, 1.4], a: 1, x: 0.9 },
];
export const TYPED = { window: [-4, 4] as [number, number], aRange: [-3, 3] as [number, number] };
export const MAX_ORDER = 6;
export const ORDER_NAMES = ["", "linear", "quadratic", "cubic", "quartic", "quintic", "sextic"];

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const subscript = (n: number | string) => String(n).split("").map((c) => "₀₁₂₃₄₅₆₇₈₉"[Number(c)]).join("");

/** The centre and point-x sliders' step: finer (0.01) over a narrow range, 0.05 over a wide one. */
export const aStepFor = (aRange: [number, number]) => (aRange[1] - aRange[0] > 4 ? 0.05 : 0.01);
export const xStepFor = (xMin: number, xMax: number) => (xMax - xMin > 4 ? 0.05 : 0.01);

/** Pₙ written out with its numbers: 1 + x + 0.5x² + …, or about a ≠ 0, 2 + 0.25(x − 4) − …. */
export function polynomialText(coeffs: number[], a: number, n: number): string {
  const base = Math.abs(a) < 1e-12 ? "x" : `(x ${a < 0 ? "+" : "−"} ${fmtSig(Math.abs(a), 4)})`;
  const biggest = Math.max(...coeffs.slice(0, n + 1).map(Math.abs), 1e-300);
  const terms: { neg: boolean; body: string }[] = [];
  for (let k = 0; k <= n; k += 1) {
    const c = coeffs[k];
    if (Math.abs(c) < 1e-12 * biggest) continue;
    const mag = Math.abs(c);
    const power = k === 0 ? "" : k === 1 ? base : `${base}${superscript(k)}`;
    const number = k > 0 && Math.abs(mag - 1) < 1e-12 ? "" : fmtSig(mag, 4);
    const body = k === 0 ? number : `${number}${power}`;
    terms.push({ neg: c < 0, body });
  }
  if (!terms.length) return "0";
  return terms.map((term, i) => (i === 0 ? `${term.neg ? "−" : ""}${term.body}` : `${term.neg ? " − " : " + "}${term.body}`)).join("");
}
