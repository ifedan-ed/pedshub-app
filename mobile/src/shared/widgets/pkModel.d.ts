// Hand-written types for pkModel.js, the widget maths the app and the website
// both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export const kFromHalfLife: (halfLife: number) => number;
export const halfLifeFromK: (k: number) => number;
export const accumulationFactor: (k: number, tau: number) => number;
export const fractionOfSteadyState: (k: number, t: number) => number;
export function doseTimes(tau: number, count: number): number[];

export function batemanAt(args: { dose: number; V: number; k: number; ka: number; F?: number; t: number }): number;
export function timeOfPeak(k: number, ka: number): number;

export type DoseMode = "bolus" | "infusion" | "oral";
export type PkParams = {
  mode: DoseMode;
  V: number;
  k: number;
  dose: number;
  tau: number;
  count: number;
  ka: number;
  F: number;
  rate: number;
  infusionHours: number;
  loading: boolean;
};
export function loadingDose(p: PkParams): number;
export function concentrationAt(p: PkParams, t: number): number;
export function steadyStateAt(p: PkParams, s: number): number;
export function steadyState(p: PkParams): { max: number; min: number; avg: number };
export function singleDoseAuc(p: PkParams): number;
export function steadyIntervalAuc(p: PkParams): number;
export function aucBetween(p: PkParams, t0: number, t1: number): number;

export type TwoLevels = { k: number; halfLife: number; c0: number } | { error: string };
export function kFromTwoLevels(c1: number, t1: number, c2: number, t2: number): TwoLevels;

export function curveSamples(p: PkParams, tEnd: number, maxPoints?: number): [number, number][];
