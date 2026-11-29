// Drug levels over time: the numbers ExponentialDecayWidget.jsx works out in
// its own body before ever drawing anything, ported from the website
// (ExponentialDecayWidget.jsx, since deleted) as one plain function of the
// controls a reader can move — so a test can call it as readily as the widget
// does. The arithmetic it calls into (kFromHalfLife, kFromTwoLevels,
// timeOfPeak, curveSamples, steadyState, the AUCs, concentrationAt,
// accumulationFactor) is pkModel.js (src/shared/widgets), which the website
// runs too. Kept apart from the widget's drawing code (which imports
// react-native and react-native-svg, neither loadable under plain Node) so
// tests/widgets-exponential-decay.test.cjs can import it directly.
import {
  accumulationFactor, aucBetween, concentrationAt, curveSamples, kFromHalfLife, kFromTwoLevels, singleDoseAuc,
  steadyIntervalAuc, steadyState, timeOfPeak, type DoseMode, type PkParams, type TwoLevels,
} from "../../shared/widgets/pkModel";
// logTicks' labels are fmtSig'd exactly as the website's are — imported
// here rather than retyped, same as every other ported widget's labels.
import { fmtSig } from "../../shared/widgets/plotHelpers";

export const MODES: { key: DoseMode; label: string }[] = [
  { key: "bolus", label: "Repeated IV bolus" },
  { key: "infusion", label: "IV infusion" },
  { key: "oral", label: "Oral" },
];
export const MAX_DOSES = 40;
export const MAX_KEEP_DOSING = 400; // "keep dosing" at τ = 1 h, t½ = 72 h: 360 doses

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Tick marks for a log₁₀ axis between 10^lo and 10^hi: decades, plus 2 and
 * 5 when there are few. */
export function logTicks(lo: number, hi: number): { value: number; label: string }[] {
  const ticks: { value: number; label: string }[] = [];
  const decades: number[] = [];
  for (let k = Math.ceil(lo - 1e-9); k <= Math.floor(hi + 1e-9); k += 1) decades.push(k);
  const mults = decades.length < 3 ? [1, 2, 5] : [1];
  for (let k = Math.floor(lo) - 1; k <= Math.ceil(hi); k += 1) {
    for (const m of mults) {
      const v = Math.log10(m) + k;
      if (v >= lo - 1e-9 && v <= hi + 1e-9) ticks.push({ value: v, label: fmtSig(m * 10 ** k, 3) });
    }
  }
  return ticks;
}

export type DecayInput = {
  mode: DoseMode;
  dose: number;
  V: number;
  elim: "halflife" | "cl";
  halfLife: number;
  cl: number;
  tau: number;
  count: number;
  keepDosing: boolean;
  ka: number;
  F: number;
  rate: number;
  infusionHours: number;
  loading: boolean;
  twoLevels: boolean;
  levels: { c1: string; t1: string; c2: string; t2: string };
  readT: number | null;
};

export type DecayState = {
  k: number; tHalf: number; CL: number; repeated: boolean; single: boolean;
  twoLv: TwoLevels | null; tEnd: number; doseCount: number; p: PkParams;
  pts: [number, number][]; ss: { max: number; min: number; avg: number };
  shaded: { t0: number; t1: number }; shadedAuc: number; ssAuc: number; oneDoseAuc: number;
  defaultT: number; t: number; cAtT: number; lastDose: number; dosingNow: boolean;
  R: number; tPeak: number;
};

/** Everything the widget reads off before drawing, for one set of control
 * values — exactly ExponentialDecayWidget.jsx's own sequence of consts,
 * from `const k = ...` through `const tPeak = ...`. */
export function deriveState(input: DecayInput): DecayState {
  const { mode, dose, V, elim, halfLife, cl, tau, count, keepDosing, ka, F, rate, infusionHours, loading, twoLevels, levels, readT } = input;
  const k = elim === "cl" ? cl / V : kFromHalfLife(halfLife);
  const tHalf = Math.LN2 / k;
  const CL = k * V;
  const repeated = mode !== "infusion";
  // One dose, given once: there is no steady state or dosing interval to
  // talk about, only a curve rising (oral) and falling.
  const single = repeated && !keepDosing && count === 1;

  const twoLv = twoLevels ? kFromTwoLevels(Number(levels.c1), Number(levels.t1), Number(levels.c2), Number(levels.t2)) : null;
  let tEnd: number;
  let doseCount = count;
  if (mode === "infusion") {
    tEnd = infusionHours + 5 * tHalf;
  } else if (keepDosing) {
    // Six half-lives (98% of steady state), so the plateau is plainly reached.
    tEnd = Math.max(6 * tHalf, 4 * tau);
    doseCount = Math.min(MAX_KEEP_DOSING, Math.floor(tEnd / tau - 1e-9) + 1);
  } else {
    const last = tau * (count - 1);
    tEnd = last + Math.max(5 * tHalf, tau, mode === "oral" ? 2 * timeOfPeak(k, ka) : 0);
  }
  if (twoLevels && twoLv && !("error" in twoLv)) tEnd = Math.max(tEnd, Number(levels.t2) * 1.15);

  const p: PkParams = { mode, V, k, dose, tau, count: doseCount, ka, F, rate, infusionHours, loading };
  const pts = curveSamples(p, tEnd);
  const ss = steadyState(p);

  // The dosing interval shaded for its AUC: the last complete one drawn.
  const shaded = !repeated || single
    ? { t0: 0, t1: tEnd }
    : (() => {
      const j = Math.max(0, Math.min(doseCount - 1, Math.floor(tEnd / tau + 1e-9) - 1));
      return { t0: j * tau, t1: (j + 1) * tau };
    })();
  const shadedAuc = aucBetween(p, shaded.t0, shaded.t1);
  const ssAuc = repeated ? steadyIntervalAuc(p) : NaN;
  const oneDoseAuc = repeated ? singleDoseAuc(p) : (rate * infusionHours) / CL;

  const defaultT = single ? Math.min(tEnd, mode === "oral" ? timeOfPeak(k, ka) : tHalf)
    : repeated ? shaded.t0 + tau / 2 : Math.min(infusionHours, tEnd);
  const t = clamp(readT ?? defaultT, 0, tEnd);
  const cAtT = concentrationAt(p, t);
  const lastDose = repeated ? tau * (doseCount - 1) : infusionHours;
  const dosingNow = repeated ? keepDosing || t < lastDose + tau : t <= infusionHours;
  const R = accumulationFactor(k, tau);
  const tPeak = mode === "oral" ? timeOfPeak(k, ka) : NaN;

  return { k, tHalf, CL, repeated, single, twoLv, tEnd, doseCount, p, pts, ss, shaded, shadedAuc, ssAuc, oneDoseAuc, defaultT, t, cAtT, lastDose, dosingNow, R, tPeak };
}

export type YDomainInfo = { peak: number; top: number; lowest: number; floor: number; yDomain: [number, number] };

/** The y-axis this plot is drawn on: linear from 0, or log₁₀ with a floor
 * (never log 0 — an oral curve starts at 0, and a level below the floor is
 * drawn on it). */
export function yDomainInfo(pts: [number, number][], ss: { max: number }, twoLv: TwoLevels | null, band: boolean, logScale: boolean): YDomainInfo {
  const cs = pts.map(([, c]) => c);
  const peak = Math.max(...cs, band ? ss.max : 0, twoLv && !("error" in twoLv) ? twoLv.c0 : 0, 1e-9);
  const top = peak * 1.15;
  // The log floor: a little below the lowest level actually drawn (so a
  // single decay fills the plot), but never more than three decades down —
  // an oral curve starts at exactly 0.
  const positives = cs.filter((c) => c > 0);
  const lowest = positives.length ? Math.min(...positives, top) : top;
  const floor = Math.max(top / 1000, lowest / 2);
  const yDomain: [number, number] = logScale ? [Math.log10(floor), Math.log10(top)] : [0, top];
  return { peak, top, lowest, floor, yDomain };
}
