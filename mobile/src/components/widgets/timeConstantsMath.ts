// "One breath, two time constants": the sliders and presets a reader needs —
// ported from the website's TimeConstantsWidget (TimeConstantsWidget.jsx,
// since deleted): the same SLIDERS, START and PRESETS. breathModel and
// DRIVING_PRESSURE are not here — they are timeConstantModel.js, in
// src/shared/widgets, the one copy the website runs too; this is only the
// widget's own local data, kept apart from the drawing code so
// tests/widgets-time-constants.test.cjs can import it directly.
import { DRIVING_PRESSURE } from "../../shared/widgets/timeConstantModel";

export type TCSlider = {
  key: "C" | "Ri" | "Re" | "rate" | "Ti" | "dP" | "Vt";
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  mode?: "pc" | "vc";
};

export const SLIDERS: TCSlider[] = [
  { key: "C", label: "Compliance C", unit: "mL/cm H₂O", min: 2, max: 60, step: 1 },
  { key: "Ri", label: "Resistance in, R_I", unit: "cm H₂O/L/s", min: 10, max: 200, step: 5 },
  { key: "Re", label: "Resistance out, R_E", unit: "cm H₂O/L/s", min: 10, max: 300, step: 5 },
  { key: "rate", label: "Rate", unit: "/min", min: 10, max: 80, step: 1 },
  { key: "Ti", label: "Inspiratory time T_I", unit: "s", min: 0.2, max: 1.5, step: 0.05 },
  // One of these two, by mode: pressure control sets the pressure and lets
  // the volume follow; volume control sets the volume and lets the
  // pressure follow.
  { key: "dP", label: "Pressure above PEEP, ΔP", unit: "cm H₂O", min: 5, max: 30, step: 1, mode: "pc" },
  { key: "Vt", label: "Set tidal volume", unit: "mL", min: 20, max: 600, step: 10, mode: "vc" },
];

export const START = { dP: DRIVING_PRESSURE, Vt: 150, mode: "pc" as const };

export type TCPreset = { name: string; values: { C: number; Ri: number; Re: number; rate: number; Ti: number } };

// Named for the mechanics they show, not for a disease: a slider position is
// a teaching example, and a disease label would read as a recommendation.
export const PRESETS: TCPreset[] = [
  // The worked example in the article: τ_I 0.4 s, τ_E 0.6 s, three of each.
  { name: "Starting point", values: { C: 10, Ri: 40, Re: 60, rate: 20, Ti: 1.2 } },
  { name: "Stiff lung, fast rate", values: { C: 4, Ri: 40, Re: 60, rate: 40, Ti: 0.5 } },
  // The same lung with its expiratory resistance tripled, at the same rate.
  { name: "Narrow airways", values: { C: 10, Ri: 40, Re: 180, rate: 20, Ti: 1.2 } },
  { name: "Narrow airways, slower rate", values: { C: 10, Ri: 40, Re: 180, rate: 8, Ti: 1.2 } },
];

export const fmt = (value: number, digits = 2) => Number(value).toFixed(digits);

// RangeSlider's label is a plain string, so "R_I" becomes "Rᵢ" using the
// Unicode Latin subscript letters (U+1D62, U+2091) rather than the <sub>
// tag the website's JSX uses — the same information, read the same way.
const SUBSCRIPT_LETTER: Record<string, string> = { I: "ᵢ", E: "ₑ" };
export function subLabel(label: string): string {
  const [head, tail] = label.split("_");
  if (!tail) return label;
  return head + (SUBSCRIPT_LETTER[tail] ?? tail);
}
