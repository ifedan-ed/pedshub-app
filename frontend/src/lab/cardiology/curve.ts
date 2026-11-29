/**
 * Where a model's curve panel puts things (ModelCurve on the website, the
 * app's own curve with react-native-svg): the scales, the ticks, each line
 * as polyline points, the shaded band and the marker at the slider. Plain
 * numbers and strings, no DOM or React, so both draw one geometry.
 *
 * The layout is split from the marker on purpose: the lines depend on every
 * input but the curve's own x, so moving that slider only moves the marker
 * and the layout is kept.
 */
import type { CurveBand, CurveLine } from './models'

/** The panel's box in its own units (the viewBox) and the room for the ticks. */
export const CURVE_BOX = Object.freeze({ width: 320, height: 150, left: 34, right: 10, top: 10, bottom: 24 })

export interface PanelLayout {
  width: number
  height: number
  /** The plotting area's edges, in viewBox units. */
  left: number; right: number; top: number; bottom: number
  xMin: number; xMax: number
  bands: { label: string; x: number; y: number; width: number; height: number }[]
  yTicks: { value: number; y: number }[]
  xTicks: { value: number; x: number }[]
  lines: { y: string; label: string; unit: string; points: string }[]
}

/** A tick step near a quarter of the span: 1, 2, 2.5, 5 or 10 times a power of ten. */
function niceStep(span: number): number {
  const raw = span / 4
  const p = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) as number
}

/**
 * One panel's layout. The y scale takes in every line and every band, in
 * whole ticks, so the target band is always on the panel.
 */
export function panelLayout(points: readonly { x: number; y: Record<string, number> }[], lines: readonly CurveLine[],
  bands: readonly CurveBand[], xMin: number, xMax: number): PanelLayout {
  const { width: W, height: H, left: L, right: R, top: T, bottom: B } = CURVE_BOX
  const ys = [...points.flatMap(p => lines.map(l => p.y[l.y])), ...bands.flatMap(b => [b.from, b.to])]
  const step = niceStep(Math.max(...ys) - Math.min(...ys) || 1)
  const yMin = Math.floor(Math.min(...ys) / step) * step
  const yMax = Math.ceil(Math.max(...ys) / step) * step
  const sx = (v: number) => L + (v - xMin) / (xMax - xMin) * (W - L - R)
  const sy = (v: number) => T + (yMax - v) / (yMax - yMin) * (H - T - B)
  const yTicks: PanelLayout['yTicks'] = []
  for (let v = yMin; v <= yMax + step / 2; v += step) {
    const value = Number(v.toFixed(6))
    yTicks.push({ value, y: sy(value) })
  }
  const xTicks: PanelLayout['xTicks'] = []
  for (let v = Math.ceil(xMin); v <= xMax; v += 1) xTicks.push({ value: v, x: sx(v) })
  return {
    width: W, height: H, left: L, right: W - R, top: T, bottom: H - B, xMin, xMax,
    bands: bands.map(b => ({ label: b.label, x: L, y: sy(b.to), width: W - L - R, height: sy(b.from) - sy(b.to) })),
    yTicks,
    xTicks,
    lines: lines.map(l => ({ y: l.y, label: l.label, unit: l.unit,
      points: points.map(p => `${sx(p.x).toFixed(1)},${sy(p.y[l.y]).toFixed(1)}`).join(' ') })),
  }
}

/** The marker's x at the slider's value, or null when the value is off the curve. */
export function markerX(layout: PanelLayout, x: number): number | null {
  if (!(x >= layout.xMin && x <= layout.xMax)) return null
  return layout.left + (x - layout.xMin) / (layout.xMax - layout.xMin) * (layout.right - layout.left)
}
