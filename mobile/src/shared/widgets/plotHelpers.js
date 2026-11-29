/**
 * Small pieces every calculus widget's plot needs, gathered so each widget
 * copes with the same awkward curves in the same way:
 *
 * - robustRange: a y-window that is not flattened by one enormous value
 *   (tan x near π/2, 1/(x−1) near 1), yet shows the whole of a well-behaved
 *   curve untrimmed.
 * - curveSegments / polylines: a curve drawn as several pieces, broken
 *   wherever it is undefined or leaps across an asymptote, so no vertical
 *   streak joins +∞ to −∞.
 * - fmt: a number for a reader, never "NaN" or "Infinity".
 * - useClipId: a per-instance id for the clipPath that keeps a steep curve
 *   inside the plot box.
 */
import { useId } from 'react'

/**
 * [lo, hi] for plotting `values` (non-finite ones ignored), always
 * including `include` (e.g. 0, or a marked point). When the full min–max
 * span is not much wider than the 5th–95th percentile span the curve is
 * well-behaved and shown whole; otherwise a few extreme values are an
 * asymptote's doing, and the window is the percentile span, generously
 * padded, with the extremes left to run off the top or bottom.
 */
export function robustRange(values, { include = [], padFrac = 0.12, fallback = [-1, 1] } = {}) {
  const finite = values.filter(Number.isFinite)
  const extra = include.filter(Number.isFinite)
  if (!finite.length && !extra.length) return fallback
  const sorted = [...finite].sort((a, b) => a - b)
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]
  let lo
  let hi
  if (sorted.length) {
    const min = sorted[0]
    const max = sorted[sorted.length - 1]
    const p5 = pick(0.05)
    const p95 = pick(0.95)
    const core = p95 - p5
    if (core > 0 && max - min > 3 * core) {
      lo = Math.max(min, p5 - 0.5 * core)
      hi = Math.min(max, p95 + 0.5 * core)
    } else {
      lo = min
      hi = max
    }
  } else {
    lo = Infinity
    hi = -Infinity
  }
  for (const v of extra) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  const span = hi - lo
  const pad = span > 0 ? span * padFrac : Math.max(1, Math.abs(hi) * 0.5)
  return [lo - pad, hi + pad]
}

/**
 * Splits [[x, y], …] into runs that may be joined by straight lines. A run
 * ends at a non-finite y, and at a leap from far above the window to far
 * below it (or back) — which on a finely sampled curve is an asymptote
 * crossed between two samples, not a steep stretch of curve.
 */
export function curveSegments(points, yLo, yHi) {
  const span = yHi - yLo
  const segments = []
  let current = []
  let prev = null
  for (const [u, v] of points) {
    if (!Number.isFinite(v)) {
      if (current.length) segments.push(current)
      current = []
      prev = null
      continue
    }
    if (prev) {
      const leap = Math.abs(v - prev[1]) > 2 * span
      const crosses = (prev[1] > yHi && v < yLo) || (prev[1] < yLo && v > yHi)
      if (leap && crosses) {
        if (current.length) segments.push(current)
        current = []
      }
    }
    current.push([u, v])
    prev = [u, v]
  }
  if (current.length) segments.push(current)
  return segments
}

/**
 * SVG `points` strings, one per run. y is held a few windows beyond the
 * plot so a value of 10¹⁵ becomes a coordinate a browser draws sensibly;
 * the clipPath trims what lies outside.
 */
export function polylines(points, x, y, yLo, yHi) {
  const span = yHi - yLo
  const top = yHi + 4 * span
  const bottom = yLo - 4 * span
  return curveSegments(points, yLo, yHi)
    .filter((seg) => seg.length > 1)
    .map((seg) => seg.map(([u, v]) => `${x(u).toFixed(1)},${y(Math.min(top, Math.max(bottom, v))).toFixed(1)}`).join(' '))
}

/** `n` evenly spaced values from lo to hi inclusive. */
export function linspace(lo, hi, n) {
  if (n < 2) return [lo]
  return Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1))
}

/**
 * A number for a reader: fixed decimals, no "-0.000", and words instead of
 * NaN or Infinity (a widget must never print either).
 */
export function fmt(v, d = 3, { nan = 'undefined', inf = 'unbounded' } = {}) {
  if (typeof v !== 'number' || Number.isNaN(v)) return nan
  if (!Number.isFinite(v)) return inf
  if (Math.abs(v) < 0.5 * 10 ** -d) return (0).toFixed(d)
  return v.toFixed(d)
}

/** A number in about `sig` significant figures, switching to a × 10ⁿ form when very large or small. */
export function fmtSig(v, sig = 4, words) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fmt(v, 0, words)
  if (v === 0) return '0'
  const abs = Math.abs(v)
  if (abs >= 1e6 || abs < 1e-4) {
    const [mant, exp] = v.toExponential(sig - 1).split('e')
    return `${mant} × 10${superscript(Number(exp))}`
  }
  return String(Number(v.toPrecision(sig)))
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }
export const superscript = (n) => String(n).split('').map((c) => SUP[c] ?? c).join('')

/** A clipPath id unique to this widget instance, safe inside url(#…). */
export function useClipId(prefix = 'awclip') {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}
