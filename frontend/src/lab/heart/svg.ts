import { esc, f } from './format'
import { FONT_FAMILY } from './theme'
import type { Theme } from './theme'
import { ALL_LAYERS } from './types'
import type { Drawing, Element, Layers } from './types'

/** Attributes whose value may be a colour token. */
const COLOUR_ATTRS = new Set(['fill', 'stroke'])

export interface SvgOptions {
  /** Resolve colour tokens with this theme; null leaves them as tokens (figures-go input). */
  theme: Theme | null
  /** Which roles to show; anything switched off is left out. */
  layers?: Layers
  /** Mark each element with data-part, for a page that listens for taps. */
  parts?: boolean
}

/** Whether an element is shown under the given switches. */
export function shown(el: Element, layers: Layers): boolean {
  switch (el.role) {
    case 'arrow': return layers.arrows
    case 'name': return layers.names
    case 'sat': return layers.sats
    case 'pressure': return layers.pressures
    default: return true
  }
}

function element(el: Element, theme: Theme | null, parts: boolean): string {
  let attrs = ''
  for (const [k, v] of el.attrs) {
    const value = theme && COLOUR_ATTRS.has(k) && v in theme ? theme[v] : v
    attrs += ` ${k}="${esc(value)}"`
  }
  if (parts && el.part) attrs += ` data-part="${esc(el.part)}"`
  return el.text === undefined ? `<${el.tag}${attrs}/>` : `<${el.tag}${attrs}>${esc(el.text)}</${el.tag}>`
}

/**
 * The drawing as SVG markup.
 *
 * With `theme: null` and nothing else, this is exactly what heartkit.py
 * writes into a figures-go args file (the golden tests hold it to that). With
 * a theme it is a standalone picture: colours resolved, the system font, a
 * title for screen readers, and the background painted so text drawn in the
 * background colour (on blood) always has its ground.
 */
export function heartSvg(d: Drawing, opts: SvgOptions): string {
  const layers = opts.layers || ALL_LAYERS
  const body = d.elements.filter(el => shown(el, layers)).map(el => element(el, opts.theme, !!opts.parts)).join('')
  if (!opts.theme) return `<svg viewBox="0 0 ${f(d.width)} ${f(d.height)}">${body}</svg>`
  const t = opts.theme
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(d.width)} ${f(d.height)}" role="img" aria-label="${esc(d.title)}"`
    + ` font-family="${esc(FONT_FAMILY)}" style="background:${esc(t.bg)}">`
    + `<title>${esc(d.title)}</title><desc>${esc(d.alt)}</desc>${body}</svg>`
}
