import { paperGrid } from './layout'
import type { EcgDrawing } from './layout'
import type { EcgTheme } from './theme'

/*
 * An EcgDrawing as SVG markup, in paper millimetres (the viewBox), so the
 * page decides the size and the squares stay square. Strokes do not scale
 * with the zoom: a trace is the same weight on a phone and a desktop.
 */

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export interface EcgSvgOptions {
  theme: EcgTheme
  /** Screen pixels per millimetre of paper, written as width and height; absent leaves sizing to CSS. */
  pxPerMm?: number
}

export function ecgSvg(d: EcgDrawing, opts: EcgSvgOptions): string {
  const t = opts.theme
  const { small, large } = paperGrid(d.width, d.height)
  const size = opts.pxPerMm ? ` width="${Math.round(d.width * opts.pxPerMm)}" height="${Math.round(d.height * opts.pxPerMm)}"` : ''
  const line = (path: string, stroke: string, width: number, extra = '') =>
    path ? `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${width}" vector-effect="non-scaling-stroke"${extra}/>` : ''
  const labels = d.labels.map(l => `<text x="${l.x}" y="${l.y}">${esc(l.text)}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.width} ${d.height}"${size} role="img" aria-label="${esc(d.title)}" style="background:${t.paper}">`
    + `<title>${esc(d.title)}</title>`
    + `<rect width="${d.width}" height="${d.height}" fill="${t.paper}"/>`
    + line(small, t.small, t.smallWidth, ' shape-rendering="crispEdges"')
    + line(large, t.large, t.largeWidth, ' shape-rendering="crispEdges"')
    + line(d.calibration, t.trace, t.traceWidth, ' stroke-linejoin="miter"')
    + line(d.ticks, t.trace, t.traceWidth)
    + d.runs.map(r => line(r.d, t.trace, t.traceWidth, ` stroke-linejoin="round" data-lead="${esc(r.lead)}"`)).join('')
    + `<g font-family="${esc(FONT)}" font-size="3.4" font-weight="600" fill="${t.label}">${labels}</g>`
    + '</svg>'
}
