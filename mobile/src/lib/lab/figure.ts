// A static figure of an operation step (the ALCAPA repair, the arch before
// and after a coarctation repair: what the heart drawer cannot draw), as the
// markup react-native-svg's SvgXml draws. The website's figureSvg resolves
// the colours with the drawer's themes, so a figure and a heart share one
// palette; this only adapts its markup to a phone.
import { figureSvg } from "@lab/cardiology/figures";
import type { StaticFigure } from "@lab/cardiology/kit";
import type { Theme } from "@lab/heart";

/**
 * The figure for one theme. On a phone the font stack is left out: a CSS
 * stack is not a font name there, and the system face is what an unnamed
 * font already is (as HeartDrawing does). The web build keeps it.
 */
export function figureXml(fig: StaticFigure, theme: Theme, web: boolean): string {
  const svg = figureSvg(fig, theme);
  return web ? svg : svg.replace(/ font-family="[^"]*"/, "");
}

/** The figure's shape (width / height) from its viewBox, so its box is sized before it draws. */
export function figureAspect(fig: StaticFigure): number {
  const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(fig.svg);
  if (!m) throw new Error(`figure ${fig.title}: no viewBox`);
  return Number(m[1]) / Number(m[2]);
}
