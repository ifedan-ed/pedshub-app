// Hand-written types for calculusModel.js, the widget maths the app and the
// website both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export type CompiledFn = {
  ast: unknown;
  dast: unknown;
  fn: (x: number) => number;
  dfn: (x: number) => number;
  d2fn: (x: number) => number;
  d3fn: (x: number) => number;
};
export class ParseError extends Error {
  pos: number;
}
export function compile(input: string): CompiledFn;
export function areaUnder(fn: (x: number) => number, a: number, x: number): number;
export function adaptiveSimpson(fn: (x: number) => number, a: number, b: number, eps?: number, maxDepth?: number): number;
export const PRESET_FUNCTIONS: { key: string; label: string; expr: string; range: [number, number]; window?: [number, number] }[];

export type Ast = unknown;
export function parseExpression(input: string, opts?: { variables?: string[] }): Ast;
export function evaluate(ast: Ast, scope: number | Record<string, number>): number;
export function differentiate(ast: Ast, wrt?: string): Ast;
export function formatExpression(ast: Ast): string;
export function derivativeChain(ast: Ast, order: number, opts?: { wrt?: string; maxNodes?: number }): Ast[];

export type DerivClass = {
  kind: "ok" | "corner" | "cusp" | "vertical" | "undefined";
  value: number;
  left: number;
  right: number;
  label: string | null;
};
export function classifyDerivative(fn: (x: number) => number, dfn: (x: number) => number, a: number): DerivClass;

export function taylorCoefficients(chain: Ast[], a: number, order?: number): { coeffs: number[]; ok: boolean };
export function taylorEval(coeffs: number[], a: number, x: number, n?: number): number;

export type IntegrandScan = { ok: true } | { ok: false; reason: "undefined" | "unbounded"; at: number };
export function scanIntegrand(fn: (x: number) => number, a: number, b: number, opts?: { samples?: number }): IntegrandScan;

export type RiemannPanel =
  | { x0: number; x1: number; height: number; sampleX: number; method: "left" | "right" | "midpoint" }
  | { x0: number; x1: number; y0: number; y1: number; method: "trapezoid" };
export function riemannSum(args: { fn: (x: number) => number; a: number; b: number; n: number; method: string }): {
  sum: number;
  panels: RiemannPanel[];
  h: number;
  n: number;
};
