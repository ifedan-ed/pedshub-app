// What a typed number box does in a browser — the same as the website's own
// widgets' <input type="number">, which react-native-web's TextInput cannot
// be: it keeps only the characters a number box takes (numberText), and the
// up and down arrows step its number (numberForKey). Kept apart from the
// widgets (which import react-native, not loadable under plain Node) so
// tests/widgets-number-keys.test.cjs can run it; webOnly.ts's webNumberBox
// and webNumberText apply it in a browser only.

/** A number box's limits, as the site's <input type="number"> had them. `step` missing is step="any". */
export type NumberLimits = { min?: number; max?: number; step?: number };

/**
 * What a number box keeps of typed text: digits, a decimal point, a sign
 * and an exponent, as Chromium's <input type="number"> does (letters, spaces
 * and other signs never get in). "x^3 - 2x" keeps "3-2", which is no
 * number, so nothing is set from it, as the site's box gave "" for it.
 */
export function numberText(typed: string): string {
  return typed.replace(/[^0-9.eE+-]/g, "");
}

// Rounds float noise off (3.5 + 0.1 is 3.6000000000000001).
const tidy = (v: number) => Math.round(v * 1e9) / 1e9;

/**
 * The text an arrow key leaves in a number box holding `text`, or null for
 * a key it does not use or a press that changes nothing. Chromium's stepping
 * (checked against it, tests/widgets-number-keys.test.cjs): one step up or
 * down; a value between steps (counted from min, else 0) goes to the next
 * one that way; an empty box steps from 0; never past min or max, and a
 * value already past one end moves only back toward the range. With no step
 * (step="any") a press is 1, from wherever the value is.
 */
export function numberForKey(key: string, text: string, { min, max, step }: NumberLimits): string | null {
  const dir = key === "ArrowUp" ? 1 : key === "ArrowDown" ? -1 : 0;
  if (!dir) return null;
  const s = step ?? 1;
  const base = step === undefined ? null : (min ?? 0);
  // The last value on the grid at or below max.
  const top = max === undefined ? undefined : base === null ? max : tidy(base + Math.floor(Number(((max - base) / s).toFixed(9))) * s);
  const clampIn = (v: number) => {
    if (min !== undefined && v < min) return min;
    if (top !== undefined && v > top) return top;
    return v;
  };
  const n = Number(text);
  let next: number;
  if (text.trim() === "" || !Number.isFinite(n)) {
    next = clampIn(tidy(dir * s));
  } else if (dir > 0 && top !== undefined && n >= top) {
    return null;
  } else if (dir < 0 && min !== undefined && n <= min) {
    return null;
  } else if (dir > 0 && min !== undefined && n < min) {
    next = min;
  } else if (dir < 0 && top !== undefined && n > top) {
    next = top;
  } else if (base === null) {
    next = clampIn(tidy(n + dir * s));
  } else {
    const k = Number(((n - base) / s).toFixed(9));
    const steps = Number.isInteger(k) ? k + dir : dir > 0 ? Math.ceil(k) : Math.floor(k);
    next = clampIn(tidy(base + steps * s));
  }
  return String(next);
}
