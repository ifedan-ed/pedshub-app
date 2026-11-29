// "The secant becomes the tangent"'s numbers and fixed data, ported from the
// website's SecantTangentWidget (SecantTangentWidget.jsx, since deleted): the
// same DOMAINS, DOMAIN_FLOOR, QUOTIENTS and quotient/ratioText functions, so
// the phone opens on the same window per preset and reads the same difference
// quotient. Kept apart from the widget's drawing code (which imports
// react-native and react-native-svg, neither loadable under plain Node) so
// tests/widgets-secant-tangent.test.cjs can import it directly.
import { classifyDerivative, type DerivClass } from "../../shared/widgets/calculusModel";
import { fmt } from "../../shared/widgets/plotHelpers";

export type QuotientKind = "right" | "left" | "central";

export type Domain = { range: [number, number]; aMin: number; aMax: number; aDefault: number };

// Each preset's window keeps it away from trouble it can't show usefully
// (1/x at 0); `a` stays at least 1 unit inside each edge so a ± h always
// lands in view. |x| opens at its corner, a = 0, because that is the point
// of choosing it; √x opens at a = 2 and can be slid down to its vertical
// tangent at 0.
export const DOMAINS: Record<string, Domain> = {
  x2: { range: [-3, 3], aMin: -2, aMax: 2, aDefault: 1 },
  x3: { range: [-2, 2], aMin: -1, aMax: 1, aDefault: 1 },
  sin: { range: [-6.3, 6.3], aMin: -5.3, aMax: 5.3, aDefault: Math.PI / 4 },
  exp: { range: [-2, 2], aMin: -1, aMax: 1, aDefault: 0.5 },
  inv: { range: [0.3, 4], aMin: 0.5, aMax: 3, aDefault: 1 },
  sqrt: { range: [0, 6], aMin: 0, aMax: 5, aDefault: 2 },
  abs: { range: [-2, 2], aMin: -1, aMax: 1, aDefault: 0 },
};

// Where a from-the-left (or central) secant would leave the domain: √x is
// undefined below 0, and 1/x has its pole at 0 — a quotient straddling it
// is nonsense, so the widget says so instead of drawing it.
export const DOMAIN_FLOOR: Record<string, { at: number; strict: boolean; why: string }> = {
  sqrt: { at: 0, strict: false, why: "x must be ≥ 0 for √x" },
  inv: { at: 0, strict: true, why: "1/x is undefined at x = 0" },
};

export const belowFloor = (floor: { at: number; strict: boolean } | undefined, v: number): boolean =>
  Boolean(floor) && (floor!.strict ? v <= floor!.at : v < floor!.at - 1e-12);

export const QUOTIENTS: { key: QuotientKind; label: string }[] = [
  { key: "right", label: "From the right, h > 0" },
  { key: "left", label: "From the left, h < 0" },
  { key: "central", label: "Central difference" },
];

export const H_MIN_EXP = -3; // h = 10^exponent, so 0.001 ...
export const H_MAX_EXP = 0; // ... to 1

/** The difference quotient of the chosen kind at step size h (h > 0). */
export function quotient(fn: (x: number) => number, a: number, h: number, kind: QuotientKind): number {
  if (kind === "central") return (fn(a + h) - fn(a - h)) / (2 * h);
  if (kind === "left") return (fn(a) - fn(a - h)) / h;
  return (fn(a + h) - fn(a)) / h;
}

/** "÷10.0" for an error ratio, or words when there is no error to divide. */
export function ratioText(e1: number, e2: number): string {
  if (!Number.isFinite(e1) || !Number.isFinite(e2)) return "no ratio: the quotient has no limit here";
  if (Math.abs(e1) < 1e-11) return "already exact to rounding";
  if (Math.abs(e2) < 1e-13) return "exact to rounding at h/10";
  return `÷${fmt(Math.abs(e1 / e2), 1)}`;
}

export type Derived = {
  fa: number;
  offDomain: boolean;
  secantSlope: number;
  tangent: DerivClass;
  hasTangent: boolean;
  tangentSlope: number;
  farX: number;
  nearX: number;
  err1: number;
  err2: number;
  f2: number;
  f3: number;
  scaled: number;
  predicted: number;
  rightQ: number;
  leftQ: number;
};

/** Everything SecantTangentWidget.jsx works out from (fn, clampedA, h, kind)
 * once f is compiled — a line-for-line port of its component body (the run
 * of `const` statements from `fa` to `leftQ`), not a second derivation in
 * different words. tests/widgets-secant-tangent.test.cjs runs this beside
 * that same run of statements, lifted from the real source. */
export function deriveSecant(
  fn: (x: number) => number,
  dfn: (x: number) => number,
  d2fn: (x: number) => number,
  d3fn: (x: number) => number,
  clampedA: number,
  h: number,
  kind: QuotientKind,
  presetKey: string
): Derived {
  const fa = fn(clampedA);
  const floor = DOMAIN_FLOOR[presetKey];
  // From the left on √x near 0, a − h leaves the domain: say so, don't draw NaN.
  const offDomain = kind !== "right" && belowFloor(floor, clampedA - h);
  const secantSlope = offDomain ? NaN : quotient(fn, clampedA, h, kind);
  const tangent = classifyDerivative(fn, dfn, clampedA);
  const hasTangent = tangent.kind === "ok";
  const tangentSlope = tangent.value;

  // The two secant points drawn: (a, f(a)) and the far end.
  const farX = kind === "left" ? clampedA - h : clampedA + h;
  const nearX = kind === "central" ? clampedA - h : clampedA;

  // Error analysis: this h and h/10, so the reader sees the order of the method.
  const err1 = secantSlope - tangentSlope;
  const err2 = offDomain ? NaN : quotient(fn, clampedA, h / 10, kind) - tangentSlope;
  const f2 = d2fn(clampedA);
  const f3 = d3fn(clampedA);
  // One-sided: (secant − tangent)/h → ±f″(a)/2 (minus from the left);
  // central: (secant − tangent)/h² → f‴(a)/6.
  const scaled = kind === "central" ? err1 / (h * h) : err1 / h;
  const predicted = kind === "central" ? f3 / 6 : kind === "left" ? -f2 / 2 : f2 / 2;

  // One-sided slopes at this very h, both ways: at a corner they disagree.
  const rightQ = quotient(fn, clampedA, h, "right");
  const leftQ = belowFloor(floor, clampedA - h) ? NaN : quotient(fn, clampedA, h, "left");

  return { fa, offDomain, secantSlope, tangent, hasTangent, tangentSlope, farX, nearX, err1, err2, f2, f3, scaled, predicted, rightQ, leftQ };
}
