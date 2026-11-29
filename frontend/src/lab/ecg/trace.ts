import { leadSignal } from './waves'
import type { Ecg, LeadName } from './types'

/*
 * A lead's line as points: the pieces of waves.ts sampled on a fixed grid,
 * with a point added exactly on every corner they name (a QRS onset, a J
 * point, the end of a T wave), and the pacing spikes put in as vertical
 * strokes. The grid is fine enough for the curves (4 ms, a tenth of a small
 * square); the corners make the timing exact, which a grid alone could not.
 */

/** Sampling step for the smooth parts, ms. 0.1 mm of paper at 25 mm/s. */
export const STEP_MS = 4

/** One point of a trace: recording time (ms) and height (mm, up positive). */
export type TracePoint = [number, number]

export interface LeadTrace {
  points: TracePoint[]
  /** Highest and lowest point, mm: what the layout makes room for. */
  max: number
  min: number
}

/** Sorted, de-duplicated sample times in [t0, t1]: the grid and every corner inside the window. */
function sampleTimes(t0: number, t1: number, corners: number[]): number[] {
  const ts: number[] = []
  for (let t = t0; t < t1; t += STEP_MS) ts.push(t)
  ts.push(t1)
  for (const c of corners) if (c > t0 && c < t1) ts.push(c)
  ts.sort((a, b) => a - b)
  const out: number[] = []
  for (const t of ts) if (!out.length || t - out[out.length - 1] > 1e-9) out.push(t)
  return out
}

/**
 * Lead `name` from t0 to t1 (ms of recording time). Each piece is added only
 * over the samples it covers (a binary search finds them), so a 10-second
 * strip costs one pass per piece rather than one per sample per piece.
 */
export function traceLead(ecg: Ecg, name: LeadName, t0: number, t1: number): LeadTrace {
  const signal = leadSignal(ecg, name, t0, t1)
  const corners: number[] = []
  for (const p of signal.pieces) corners.push(...p.corners)
  for (const s of signal.spikes) corners.push(s.tau)
  const ts = sampleTimes(t0, t1, corners)
  const vs = new Float64Array(ts.length)
  const lowerBound = (x: number) => { let lo = 0, hi = ts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < x) lo = m + 1; else hi = m } return lo }
  for (const p of signal.pieces) {
    const a = Math.max(lowerBound(p.from), 0)
    for (let i = a; i < ts.length && ts[i] < p.to; i++) vs[i] += p.at(ts[i])
  }
  // Keyed by time to the nanosecond: a corner that landed on a grid time was
  // merged with it above.
  const key = (t: number) => Math.round(t * 1e6)
  const spikesAt = new Map<number, number>()
  for (const s of signal.spikes) if (s.tau >= t0 && s.tau <= t1) spikesAt.set(key(s.tau), (spikesAt.get(key(s.tau)) ?? 0) + s.height)
  const points: TracePoint[] = []
  let max = 0, min = 0
  ts.forEach((t, i) => {
    const v = vs[i]
    points.push([t, v])
    const spike = spikesAt.get(key(t))
    // A spike is a stroke of no width from the trace's level and back, drawn
    // in the same line so it sits on top of the waves it falls on.
    if (spike !== undefined) { points.push([t, v + spike], [t, v]); max = Math.max(max, v + spike); min = Math.min(min, v + spike) }
    max = Math.max(max, v); min = Math.min(min, v)
  })
  return { points, max, min }
}
