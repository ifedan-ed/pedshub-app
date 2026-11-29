// The arithmetic of lib/onScreen.ts, apart from React Native so the tests
// can run it.

/** Whether a view at `top` (window coordinates) and `height` tall is within
 * a screen's height of the window `windowH` tall: loaded a little before it
 * is reached, as a browser's lazy loading does. */
export function nearScreen(top: number, height: number, windowH: number): boolean {
  if (!(height > 0) || !(windowH > 0)) return false;
  return top < windowH * 2 && top + height > -windowH;
}
