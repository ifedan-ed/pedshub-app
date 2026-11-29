// The width a widget's plot is drawn at, for its box's measured width — the
// rule itself, without react-native, so tests/widgets-slider-geometry.test.cjs
// can run it under plain Node. Widgets call plotWidthFor in useWidgetWidth.ts,
// which passes the platform.

/** A plot is never drawn narrower than this on iOS and Android, as always. */
export const PHONE_MIN_PLOT_WIDTH = 260;

/**
 * In a browser the box's own width, however narrow: the site's own widgets
 * shrank their plot to fit, and at a 320 px window 260 would reach past the
 * card's border. On the phone never under 260, as it has always been (on a
 * 320-pt phone that reaches 2 pt into the card's padding in an article and
 * 20 pt past its border in a result's explanation; changing it there is the
 * owner's call, and a one-line change here).
 */
export function plotWidthOn(width: number, web: boolean): number {
  return web ? width : Math.max(PHONE_MIN_PLOT_WIDTH, width);
}
