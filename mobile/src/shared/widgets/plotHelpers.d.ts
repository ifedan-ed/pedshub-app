// Hand-written types for plotHelpers.js, the widget maths the app and the
// website both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export function robustRange(
  values: number[],
  opts?: { include?: number[]; padFrac?: number; fallback?: [number, number] }
): [number, number];
export function curveSegments(points: [number, number][], yLo: number, yHi: number): [number, number][][];
export function polylines(
  points: [number, number][],
  x: (u: number) => number,
  y: (v: number) => number,
  yLo: number,
  yHi: number
): string[];
export function linspace(lo: number, hi: number, n: number): number[];
export function fmt(v: number, d?: number, words?: { nan?: string; inf?: string }): string;
export function fmtSig(v: number, sig?: number, words?: { nan?: string; inf?: string }): string;
export function superscript(n: number | string): string;
export function useClipId(prefix?: string): string;
