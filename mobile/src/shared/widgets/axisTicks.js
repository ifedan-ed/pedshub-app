/**
 * "Nice" axis ticks for the calculus widgets' plots: round numbers (1, 2, or
 * 5 times a power of ten) spanning a data range, the way any graphing tool
 * picks them, so a reader can actually read a value off the axis instead of
 * guessing between unlabelled gridlines.
 */

/** Round tick values covering [lo, hi], roughly `count` of them. */
export function niceTicks(lo, hi, count = 5) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return []
  if (lo > hi) { const t = lo; lo = hi; hi = t }
  if (lo === hi) return [lo]
  const span = hi - lo
  const rawStep = span / Math.max(1, count)
  const mag = 10 ** Math.floor(Math.log10(rawStep))
  const norm = rawStep / mag
  const niceNorm = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10
  const step = niceNorm * mag
  const start = Math.ceil((lo - step * 1e-9) / step) * step
  const ticks = []
  for (let v = start; v <= hi + step * 1e-9; v += step) {
    // Snap away binary-float noise (0.6 landing as 0.6000000000000001) before
    // it reaches a reader as an axis label.
    const snapped = Number((Math.round(v / step) * step).toFixed(10))
    ticks.push(snapped === 0 ? 0 : snapped) // avoid -0
  }
  return ticks
}

/** How many decimal places a step this size deserves, e.g. 0.2 → 1, 5 → 0. */
export function tickDecimals(step) {
  if (!Number.isFinite(step) || step <= 0) return 0
  const s = step.toFixed(10).replace(/0+$/, '')
  const dot = s.indexOf('.')
  return dot === -1 ? 0 : Math.min(4, s.length - dot - 1)
}

/** Ticks with ready-to-print labels, all sharing one decimal precision. */
export function axisTicks(lo, hi, count = 5) {
  const values = niceTicks(lo, hi, count)
  if (!values.length) return []
  const step = values.length > 1 ? Math.abs(values[1] - values[0]) : Math.abs(values[0]) || 1
  const decimals = tickDecimals(step)
  return values.map((value) => ({ value, label: Number(value.toFixed(decimals)).toString() }))
}
