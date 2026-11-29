// Hand-written types for odeModel.js, the widget maths the app and the website
// both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export function compileRate(text: string): (t: number, y: number) => number;

export type OdeSolution = { points: [number, number][]; blewUp: boolean; at: number | null };
export function eulerSolve(F: (t: number, y: number) => number, y0: number, T: number, dt: number): OdeSolution;
export function rk4Solve(F: (t: number, y: number) => number, y0: number, T: number, dt: number): OdeSolution;

export type OdeParam = { key: string; label: string; min: number; max: number; step: number; value: number };
export type OdePreset = {
  key: string;
  label: string;
  y0: number;
  T: number;
  params: OdeParam[];
  expr: (p: Record<string, number>) => string;
  exact: ((p: Record<string, number>, y0: number) => (t: number) => number) | null;
};
export const ODE_PRESETS: OdePreset[];
export function defaultParams(preset: OdePreset): Record<string, number>;
