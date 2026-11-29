// Euler's method's own small piece of wording, ported from the website's
// EulerWidget (EulerWidget.jsx, since deleted): the rest of the maths
// (ODE_PRESETS, compileRate, eulerSolve, rk4Solve, defaultParams) is
// odeModel.js, the one copy, which the website runs too
// (@/shared/widgets/odeModel). Kept apart from the widget's drawing code
// (which imports react-native and react-native-svg, neither loadable under
// plain Node) so tests/widgets-euler-method.test.cjs can import it directly.
import { fmt } from "../../shared/widgets/plotHelpers";

/** How much smaller halving Δt made the error — "÷4.1", or the two
 * edge cases the website calls out by name instead of a meaningless ratio. */
export function ratioText(e1: number, e2: number): string {
  if (!Number.isFinite(e1) || !Number.isFinite(e2)) return "no ratio";
  if (e1 < 1e-10) return "Euler is already exact here";
  if (e2 < 1e-12) return "exact at Δt/2";
  return `÷${fmt(e1 / e2, 2)}`;
}
