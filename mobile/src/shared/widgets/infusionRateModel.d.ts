// Hand-written types for infusionRateModel.js, the widget maths the app and
// the website both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export function rateFromDose(args: { dose: number; weightKg: number; concentration: number }): number | null;
export function doseFromRate(args: { rate: number; weightKg: number; concentration: number }): number | null;

export type InfusionPreset = {
  name: string;
  perKg: number | null;
  concentration: number | null;
  mix: string | null;
  dose: { min: number; max: number; step: number; start: number };
  historical?: boolean;
};
export function concentrationOf(preset: InfusionPreset, weightKg: number): number;
export function clamp(value: number, min: number, max: number): number;

export const PRESETS: InfusionPreset[];
export const WEIGHT: { min: number; max: number; step: number; sliderMax: number };
export const CUSTOM_CONC: { min: number; max: number; step: number; sliderMin: number; sliderMax: number };
export const RATE: { min: number; max: number; step: number; sliderMax: number };
