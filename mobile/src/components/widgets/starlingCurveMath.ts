// The Frank–Starling curve of a failing heart — the maths and fixed numbers,
// ported from the website's StarlingCurveWidget (StarlingCurveWidget.jsx,
// since deleted): the same RESTING_NEED, CONGESTION_AT, P_MAX, CI_MAX_AXIS,
// HEARTS, cardiacIndex, pressureForNeed, status and STATUS_TEXT. Kept apart
// from the widget's drawing code (which imports react-native and
// react-native-svg, neither loadable under plain Node) so
// tests/widgets-starling-curve.test.cjs can import it directly.
export const RESTING_NEED = 3.5; // L/min/m²
export const CONGESTION_AT = 20; // mm Hg, schematic
export const P_MAX = 30;
export const CI_MAX_AXIS = 7;

export type Heart = { name: string; CImax: number; P0: number };

export const HEARTS: Heart[] = [
  { name: "Normal", CImax: 6, P0: 8 },
  { name: "Failing", CImax: 3, P0: 10 },
  { name: "Failing + inotrope", CImax: 4.5, P0: 9 },
  { name: "Failing + afterload reduction", CImax: 3.8, P0: 10 },
];

export function cardiacIndex(heart: Heart, P: number): number {
  const { CImax, P0 } = heart;
  return CImax * (1 - Math.exp(-P / P0));
}

/** The filling pressure at which this heart first meets the resting need, or null if it never does. */
export function pressureForNeed(heart: Heart, need = RESTING_NEED): number | null {
  const { CImax, P0 } = heart;
  if (CImax <= need) return null;
  return -P0 * Math.log(1 - need / CImax);
}

export type Status = "below" | "congested" | "met";

export function status(heart: Heart, P: number): Status {
  const ci = cardiacIndex(heart, P);
  if (ci < RESTING_NEED) return "below";
  if (P >= CONGESTION_AT) return "congested";
  return "met";
}

export const STATUS_TEXT: Record<Status, string> = {
  below: "Output below the resting need: the kidneys keep salt and water, and filling pressure keeps rising",
  congested: "Need met, but only at a filling pressure that congests the lungs",
  met: "Need met without congestion",
};
