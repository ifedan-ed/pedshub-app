// Hand-written types for timeConstantModel.js, the widget maths the app and
// the website both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export const DRIVING_PRESSURE: number;

export type BreathPoint = { t: number; v: number; phase: "in" | "out" };
export type BreathModel = {
  mode: "pc" | "vc";
  ti: number;
  te: number;
  cycle: number;
  tauI: number;
  tauE: number;
  full: number;
  trapped: number;
  tidal: number;
  endInspiration: number;
  points: BreathPoint[];
  autoPeep: number;
  plateau: number;
  inspiredShare: number;
  expiredShare: number;
  teInTauE: number;
  tiInTauI: number;
};

export function breathModel(args: {
  C: number;
  Ri: number;
  Re: number;
  rate: number;
  Ti: number;
  drivingPressure?: number;
  breaths?: number;
  mode?: "pc" | "vc";
  Vt?: number;
}): BreathModel;

export function volumeControlModel(args: {
  C: number;
  Ri: number;
  Re: number;
  rate: number;
  Ti: number;
  Vt: number;
  breaths?: number;
}): BreathModel;

export function shareAfter(n: number): number;
