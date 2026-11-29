/**
 * The static drawings an operation step shows where the heart kit cannot
 * draw the change (coronary arteries for ALCAPA; the arch before and after a
 * coarctation repair). They come from figures-go args files as token SVG
 * (fill="arterial", stroke="edge"), copied and checked by
 * scripts/sync-heart-kit.py, which allows drawing elements only.
 *
 * Colours are resolved here with the drawer's own themes, so a static
 * drawing and a drawn heart share one palette in light and in dark.
 */
import { FONT_FAMILY } from '../heart'
import type { Theme } from '../heart'
import type { StaticFigure } from './kit'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The figure as a standalone SVG for one theme. A colour that is neither a
 * token of the theme nor a literal colour (none, #rrggbb) is an error: the
 * drawing would otherwise be painted black where figures-go paints it.
 */
export function figureSvg(fig: StaticFigure, theme: Theme): string {
  const m = /^<svg viewBox="([^"]+)">/.exec(fig.svg)
  if (!m) throw new Error(`figure ${fig.title}: expected <svg viewBox="...">`)
  const body = fig.svg.slice(m[0].length).replace(/ (fill|stroke)="([^"]*)"/g, (_all, attr: string, value: string) => {
    if (value === 'none' || /^#[0-9a-fA-F]{3,8}$/.test(value)) return ` ${attr}="${value}"`
    if (!(value in theme) || value === 'name') throw new Error(`figure ${fig.title}: no colour ${JSON.stringify(value)} in the ${theme.name} theme`)
    return ` ${attr}="${theme[value]}"`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${m[1]}" role="img" aria-label="${esc(fig.title)}"`
    + ` font-family="${esc(FONT_FAMILY)}" style="background:${esc(theme.bg)}">`
    + `<title>${esc(fig.title)}</title><desc>${esc(fig.alt)}</desc>${body}`
}
