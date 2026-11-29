// Hand-written types for axisTicks.js, the widget maths the app and the
// website both run (the website reads the .js itself;
// docs/internals/app-widgets-on-the-site.md).
export function niceTicks(lo: number, hi: number, count?: number): number[];
export function tickDecimals(step: number): number;
export function axisTicks(lo: number, hi: number, count?: number): { value: number; label: string }[];
