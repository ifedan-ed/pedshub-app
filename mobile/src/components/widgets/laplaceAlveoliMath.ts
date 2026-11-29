// Two alveoli, one airway, and the law of Laplace between them — the maths and
// fixed numbers, ported from the website's LaplaceAlveoliWidget
// (LaplaceAlveoliWidget.jsx, since deleted): the same NO_SURFACTANT_TENSION,
// EQUAL_WITHIN, tension, alveolus, flowBetween, fmt1 and fmtT. Kept apart from
// the widget's drawing code (which imports react-native and react-native-svg,
// neither loadable under plain Node) so tests/widgets-laplace-alveoli.test.cjs
// can import it directly.
export const NO_SURFACTANT_TENSION = 50; // dyn/cm = mN/m
export const EQUAL_WITHIN = 0.5; // cm H2O

export function tension(radius: number, surfactant: boolean): number {
  if (!surfactant) return NO_SURFACTANT_TENSION;
  return 5 + 25 * Math.min(1, (radius / 100) ** 2);
}

export type Alveolus = { radius: number; T: number; P: number };

/** P = 2T ÷ r, with T in dyn/cm and r in µm, returned in cm H₂O. */
export function alveolus(radius: number, surfactant: boolean): Alveolus {
  const T = tension(radius, surfactant);
  const pascals = (2 * T * 1e-3) / (radius * 1e-6);
  return { radius, T, P: pascals / 98.0665 };
}

export type Flow = "AtoB" | "BtoA" | null;

export function flowBetween(a: Alveolus, b: Alveolus): Flow {
  const diff = a.P - b.P;
  if (Math.abs(diff) <= EQUAL_WITHIN) return null;
  return diff > 0 ? "AtoB" : "BtoA";
}

export const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
export const fmtT = (v: number) =>
  Number.isInteger(Math.round(v * 100) / 100) ? String(Math.round(v)) : (Math.round(v * 100) / 100).toString();
