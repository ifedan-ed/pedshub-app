// The Fundamental Theorem's numbers, ported from the website's
// AreaFunctionWidget (AreaFunctionWidget.jsx, since deleted): the same
// formulas, called on the same shared calculusModel (areaUnder, compile), so
// the readout on the phone is the readout on the web. Kept apart from the
// widget's own drawing code so a test can run it directly —
// tests/widgets-area-function.test.cjs runs this beside the website's own
// `here` calculation (lifted from the .jsx source) and checks every number
// agrees, for many (text, a, x, h) combinations.
//
// Relative imports, not the "@/" alias the rest of src/components uses: this
// file (like src/lib) is required directly under plain Node by that test,
// which cannot resolve the alias — only Metro, bundling the app, does.
import { areaUnder, PRESET_FUNCTIONS } from "../../shared/widgets/calculusModel";
import { superscript } from "../../shared/widgets/plotHelpers";

export const DEFAULT_RANGE: [number, number] = [-3, 3];
export const DELTA = 0.001;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The x-window a typed function opens the widget on: a preset's own range,
 * or DEFAULT_RANGE for anything typed by hand. */
export function rangeFor(text: string): [number, number] {
  const preset = PRESET_FUNCTIONS.find((p) => p.expr === text);
  return preset ? preset.range : DEFAULT_RANGE;
}

/** A′(x) from the integrals alone: a central difference of A, falling back
 * to a one-sided one at the edge of f's domain (√x at 0, where A(x − δ)
 * would need f below 0). */
export function slopeOfArea(fn: (x: number) => number, a: number, x: number, delta = DELTA): number {
  const A = (u: number) => areaUnder(fn, a, u);
  const central = (A(x + delta) - A(x - delta)) / (2 * delta);
  if (Number.isFinite(central)) return central;
  const forward = (A(x + delta) - A(x)) / delta;
  if (Number.isFinite(forward)) return forward;
  return (A(x) - A(x - delta)) / delta;
}

/** A typed rule as the website shows it (prettyRule): x^2 → x², 2*x → 2 × x,
 * sqrt( → √(. There is no DOM here to hold a raised <sup>, so a numeric
 * exponent (every preset's is: x^2, x^3) becomes a real superscript
 * character via the shared `superscript`; anything else — a typed x^(1/3) —
 * is left as "^1/3" rather than mis-rendered. */
export function prettyRuleText(expr: string): string {
  const src = String(expr).replace(/\*\*/g, "^").replace(/\*/g, " × ").replace(/sqrt\(/g, "√(");
  const re = /\^(\([^()]*\)|-?[\w.]+)/g;
  const out: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null = re.exec(src);
  while (m) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const exp = m[1].startsWith("(") && m[1].endsWith(")") ? m[1].slice(1, -1) : m[1];
    out.push(/^-?[0-9.]+$/.test(exp) ? superscript(exp) : `^${exp}`);
    last = m.index + m[0].length;
    m = re.exec(src);
  }
  if (last < src.length) out.push(src.slice(last));
  return out.join("");
}

export type StripRow = { from: number; to: number; mid: number; height: number; area: number };
export type MidSum = { n: number; w: number; total: number; rows: StripRow[] };
export type Elsewhere = { u: number; slope: number; height: number };
export type Shrink = { step: number; Aend: number; whole: number; ratio: number; rect: number; cap: number };
export type Here = {
  fx: number;
  Ax: number;
  Axh: number;
  strip: number;
  Aplus: number;
  Aminus: number;
  shrink: Shrink[];
  fxh: number;
  strips4: MidSum;
  moreStrips: MidSum[];
  elsewhere: Elsewhere[];
  rect: number;
  ratio: number;
  slope: number;
};

/** Everything at the reader's x: the height of the curve, the two running
 * totals either side of the strip from x to x + h, how that strip breaks
 * into a rectangle and a cap, and the same comparison a little further
 * along. Exactly AreaFunctionWidget's `here`, as a plain function of fn and
 * the four numbers a reader can move (a, x, h) plus the window f is drawn
 * on — so it can be called from a test as readily as from the widget. */
export function computeHere(fn: (x: number) => number, aPos: number, x: number, h: number, rMin: number, rMax: number): Here {
  const Ax = areaUnder(fn, aPos, x);
  const Axh = areaUnder(fn, aPos, x + h);
  const fx = fn(x);
  const strip = Axh - Ax;
  // How A(x) is added up: midpoint rectangles, first four kept as rows, then
  // the same sum with more and thinner strips.
  const midSum = (n: number): MidSum => {
    const w = (x - aPos) / n;
    let total = 0;
    const rows: StripRow[] = [];
    for (let i = 0; i < n; i += 1) {
      const mid = aPos + (i + 0.5) * w;
      const height = fn(mid);
      total += height * w;
      if (n === 4) rows.push({ from: aPos + i * w, to: aPos + (i + 1) * w, mid, height, area: height * w });
    }
    return { n, w, total, rows };
  };
  const strips4 = midSum(4);
  const moreStrips = [8, 16, 100, 1000].map(midSum);
  // The same comparison at other points, so the match is seen to hold everywhere.
  const elsewhere = [x - 1, x - 0.5, x + 0.5]
    .filter((u) => u >= rMin && u <= rMax)
    .map((u) => ({ u, slope: slopeOfArea(fn, aPos, u), height: fn(u) }));
  const Aplus = areaUnder(fn, aPos, x + DELTA);
  const Aminus = areaUnder(fn, aPos, x - DELTA);
  // Strip ÷ step for narrower and narrower steps, closing on f(x): the whole
  // strip, the rectangle f(x)·step and the cap on top, each divided by the step.
  const steps = [h, 0.1, 0.01, 0.001].filter((v, i, all) => all.indexOf(v) === i);
  const shrink: Shrink[] = steps.map((step) => {
    const Aend = areaUnder(fn, aPos, x + step);
    const whole = Aend - Ax;
    return { step, Aend, whole, ratio: whole / step, rect: fx, cap: (whole - fx * step) / step };
  });
  return {
    fx, Ax, Axh, strip, Aplus, Aminus, shrink, fxh: fn(x + h), strips4, moreStrips, elsewhere,
    rect: fx * h,
    ratio: strip / h,
    slope: slopeOfArea(fn, aPos, x),
  };
}
