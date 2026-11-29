// What RangeSlider does with a key, in a browser — the same keys, and the
// same steps, as the <input type="range"> the website's own widgets use:
// an arrow moves one step (right and up raise it, left and down lower it),
// Page Up / Page Down a tenth of the range, Home and End go to either end.
// Keys exist only in a browser (RangeSlider's keyboard props go through
// webOnly), so everything here is the browser's grid; a drag on the phone
// keeps the phone's own grid (snapToPhoneStep).
// Kept apart from RangeSlider.tsx (which imports react-native, not loadable
// under plain Node) so tests/widgets-slider-keys.test.cjs can run it.

/**
 * `v` on the slider's grid of steps, inside [min, max], without float noise —
 * in a browser. The grid a browser's <input type="range"> uses: steps counted from `min`
 * (not from 0), the nearer of two grid values (the higher on a tie), and
 * never past `max` (the last step below it, when `max` is off the grid).
 * On a range that starts on a step (most) that is the same as rounding to a
 * multiple of `step`; on one that does not (derivative-plotter's point
 * slider over a typed x-range, riemann-sums' a and b over an odd window) it
 * is where the website's own widgets' sliders stopped.
 */
export function snapToStep(v: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, v));
  // The step count to 9 places first: a browser works in exact decimals, so
  // (1 - -2.5) / 0.008 is 437.5 to it (a tie, which goes up), where floats
  // give 437.49999999999994 and Math.round would go down.
  let n = Math.round(Number(((clamped - min) / step).toFixed(9)));
  // 1e-9: (max - min) / step is a whole number off by float noise on a
  // range that ends on a step (2.5 - -2.5 over 0.05 is 100.00000000000001).
  if (min + n * step > max + 1e-9) n -= 1;
  const snapped = min + Math.max(0, n) * step;
  // Kills float noise (0.3000000004) before it reaches the output text.
  return Math.round(snapped * 1e6) / 1e6;
}

/**
 * `v` on the slider's grid as the app has always placed it on iOS and
 * Android: the nearest multiple of `step` counted from 0, then kept inside
 * [min, max]. On a range that starts on a step (nearly all) this is the same
 * as snapToStep; on one that does not (derivative-plotter's point over a
 * typed x-range, riemann-sums' and area-function's a, b and x over an odd
 * window) it is where a drag on the phone has always stopped. Kept for the
 * phone so the browser-grid fix changes nothing a phone user can reach.
 */
export function snapToPhoneStep(v: number, min: number, max: number, step: number): number {
  const snapped = Math.round(v / step) * step;
  const clamped = Math.min(max, Math.max(min, snapped));
  return Math.round(clamped * 1e6) / 1e6;
}

/**
 * The value a key moves the slider to, or null for a key it does not use.
 * A step is taken from the value the slider shows, not from the raw one: a
 * browser's <input type="range"> first puts its value on its grid and inside
 * its ends (a preset's rate of 8 on a 10-80 slider is 10 to it; derivative-
 * plotter-second's x = 1 on a grid from -2.5 by 0.008 is 1.004), and its
 * keys step from there (8 -> 11, not 10; Page Up 1.004 -> 1.508, not 1.5).
 */
export function valueForKey(key: string, value: number, min: number, max: number, step: number): number | null {
  const page = Math.max(step, (max - min) / 10);
  const cur = snapToStep(value, min, max, step);
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return snapToStep(cur + step, min, max, step);
    case "ArrowLeft":
    case "ArrowDown":
      return snapToStep(cur - step, min, max, step);
    case "PageUp":
      return snapToStep(cur + page, min, max, step);
    case "PageDown":
      return snapToStep(cur - page, min, max, step);
    case "Home":
      return min;
    case "End":
      return snapToStep(max, min, max, step); // max itself, unless it is off the grid
    default:
      return null;
  }
}
