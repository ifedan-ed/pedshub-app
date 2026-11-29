import { placeBeats, wavesOf } from './timeline'
import type { PlacedBeat } from './timeline'
import type { Ecg, Lead, LeadName, LeadPShape, StShape, TShape, Waves } from './types'

/*
 * What one lead records: the waves of every beat (README "How to draw one
 * beat") plus the continuous atrial or sine wave, as a sum of pieces.
 *
 * A piece covers a stretch of recording time and gives its height there in
 * mm (10 mm/mV). It also lists its corners: the moments where the line turns
 * sharply or a wave starts or ends. The sampler (trace.ts) always puts a
 * point exactly on each corner, so a QRS that starts at 1073 ms is drawn
 * starting at 1073 ms, not at the nearest sample, and a learner who measures
 * it on the paper gets the number in the data.
 *
 * The percentages that shape the T wave and the P-wave notch are the
 * README's drawing choices. Where a wave must end (T at qt, U at qu) it ends
 * there exactly; the shapes only decide what happens in between.
 */

export interface Piece {
  from: number
  to: number
  /**
   * Height in mm at recording time tau, for from <= tau < to. Half-open, so
   * where one piece hands over to the next (the QRS to the ST segment at the
   * J point) the shared moment is counted once.
   */
  at: (tau: number) => number
  corners: number[]
}

/** A pacing spike: a vertical line of no width drawn on top of the trace. */
export interface SpikeMark { tau: number; height: number }

const DEFAULT_Q_MS = 20

// ---- unit shapes on x in [0, 1] ------------------------------------------

const halfSine = (x: number) => Math.sin(Math.PI * x)

/*
 * Two equal humps with a dip of about a quarter of their height between them
 * (left atrial enlargement): a sine with a little of its third harmonic taken
 * the other way. 0.3 gives a dip to 76% of the peak; the peak is found once
 * here so the wave reaches exactly `p`.
 */
const NOTCH_K = 0.3
const notchRaw = (x: number) => Math.sin(Math.PI * x) + NOTCH_K * Math.sin(3 * Math.PI * x)
const NOTCH_PEAK = (() => { let m = 0; for (let i = 0; i <= 2000; i++) m = Math.max(m, notchRaw(i / 2000)); return m })()
const notched = (x: number) => notchRaw(x) / NOTCH_PEAK

function pUnit(shape: LeadPShape): ((x: number) => number) | null {
  switch (shape) {
    case 'normal': case 'retrograde': return halfSine
    // Narrower at the top: the tall pointed P of right atrial enlargement.
    case 'peaked': return x => halfSine(x) ** 2
    case 'notched': return notched
    case 'none': return null
    case 'biphasic': return null // two pieces, below
  }
}

/** A smooth curve through keyframes: cosine easing, so each keyframe is a turning point with no kink. */
function eased(keys: [number, number][]): (x: number) => number {
  return x => {
    for (let i = 1; i < keys.length; i++) {
      const [x0, y0] = keys[i - 1], [x1, y1] = keys[i]
      if (x <= x1) {
        const u = (x - x0) / (x1 - x0)
        return y0 + (y1 - y0) * (1 - Math.cos(Math.PI * u)) / 2
      }
    }
    return keys[keys.length - 1][1]
  }
}

/** Where the T wave sits in the gap G between the end of the QRS and the end of T, and its outline. */
interface TForm { share: number; unit: (x: number) => number }
const T_FORMS: Record<TShape, TForm> = {
  // Last 65% of G, peak at 60% of its own width: slower up than down.
  normal: { share: 0.65, unit: eased([[0, 0], [0.6, 1], [1, 0]]) },
  flat: { share: 0.65, unit: eased([[0, 0], [0.6, 1], [1, 0]]) },
  // Long QT type 1: broad-based, last 90% of G, peak at 55%.
  broad: { share: 0.9, unit: eased([[0, 0], [0.55, 1], [1, 0]]) },
  // Long QT type 2: two humps, the second 80% of the first, a dip to 60% between.
  notched: { share: 0.75, unit: eased([[0, 0], [0.32, 1], [0.52, 0.6], [0.68, 0.8], [1, 0]]) },
  // Long QT type 3: a late, symmetrical T after a long flat ST segment.
  late: { share: 0.35, unit: eased([[0, 0], [0.5, 1], [1, 0]]) },
  // Hyperkalemia: tented. Straight sides, a slightly rounded tip.
  peaked: {
    share: 0.5,
    unit: x => {
      const tip = 0.06
      if (Math.abs(x - 0.5) >= tip) return x < 0.5 ? x / 0.5 : (1 - x) / 0.5
      // A parabola joined to both sides with the same slope and height.
      const d = (x - 0.5) / tip
      return 1 - tip / 0.5 * (1 + d * d) / 2
    },
  },
}

/** Height of the ST segment at x in [0, 1] from J point to T onset. */
function stLevel(shape: StShape, st: number, x: number): number {
  switch (shape) {
    case 'flat': return st
    // Strain: starts at half of st and slopes down to st at the T wave.
    case 'downsloping': return st / 2 + (st / 2) * x
    case 'convex': return st + 0.3 * Math.abs(st) * halfSine(x)
    case 'concave': return st - 0.3 * Math.abs(st) * halfSine(x)
  }
}

/** The ST level at the J point, where the QRS line hands over to the ST segment. */
function jLevel(shape: StShape, st: number): number {
  return shape === 'downsloping' ? st / 2 : st
}

// ---- the QRS -------------------------------------------------------------

/**
 * The corners of one lead's QRS, in ms after its onset and mm: straight lines
 * from the baseline through q (down), r (up), s (down), r2 (up), ending at the
 * J point. Each present deflection gets a slot of time and its corner sits in
 * the middle of the slot. Slots (README step 2): a q takes q_ms; the last
 * deflection takes qrs_terminal_ms if the shape gives one; the others share
 * what is left equally. A delta wave first ramps for delta_ms to a quarter of
 * the lead's first present deflection, and the slots share the time after it.
 * When every deflection has a fixed slot (a paced V6 whose only deflection is
 * the slurred terminal R) the slots run from the start and the line from the
 * last corner to the J point takes the rest: the slow downstroke the README
 * asks for.
 */
export function qrsCorners(lead: Lead, w: Waves, qrsScale = 1, j = 0): [number, number][] {
  const total = w.intervals_ms.qrs as number
  const shape = w.shape
  const parts: { size: number; ms?: number }[] = []
  const q = lead.q * qrsScale, r = lead.r * qrsScale, s = lead.s * qrsScale, r2 = (lead.r2 ?? 0) * qrsScale
  if (lead.q > 0) parts.push({ size: -q, ms: lead.q_ms ?? DEFAULT_Q_MS })
  if (lead.r > 0) parts.push({ size: r })
  if (lead.s > 0) parts.push({ size: -s })
  if ((lead.r2 ?? 0) > 0) parts.push({ size: r2 })
  const out: [number, number][] = [[0, 0]]
  let start = 0
  if (shape.delta_ms) {
    // The slow slur of pre-excitation: a straight ramp toward the lead's
    // first present deflection, to a quarter of it (README step 2), so the
    // delta wave never points against the start of the QRS. Zero deflections
    // are not deflections: in a QS lead (V1 and aVR of wpw-9y) the first is
    // the S, and the ramp runs down into it as one slurred downstroke.
    const first = parts.length ? parts[0].size : 0
    out.push([shape.delta_ms, 0.25 * first])
    start = shape.delta_ms
  }
  if (!parts.length) {
    out.push([total, j])
    return out
  }
  const last = parts[parts.length - 1]
  if (shape.qrs_terminal_ms && last.ms === undefined) last.ms = shape.qrs_terminal_ms
  const fixed = parts.reduce((sum, p) => sum + (p.ms ?? 0), 0)
  const free = parts.filter(p => p.ms === undefined)
  const left = total - start - fixed
  if (left < 0 || (free.length && left <= 0)) throw new Error(`QRS of ${total} ms cannot hold its deflections (${fixed} ms fixed after ${start} ms)`)
  for (const p of free) p.ms = left / free.length
  let t = start
  for (const p of parts) {
    out.push([t + (p.ms as number) / 2, p.size])
    t += p.ms as number
  }
  out.push([total, j])
  return out
}

/** A piecewise straight line through corners [ms, mm], shifted to start at tau0. */
function polyline(tau0: number, corners: [number, number][]): Piece {
  const ts = corners.map(([t]) => tau0 + t)
  return {
    from: ts[0], to: ts[ts.length - 1], corners: ts,
    at: tau => {
      for (let i = 1; i < ts.length; i++) {
        if (tau <= ts[i]) {
          const [a, b] = [ts[i - 1], ts[i]]
          const u = b === a ? 1 : (tau - a) / (b - a)
          return corners[i - 1][1] + (corners[i][1] - corners[i - 1][1]) * u
        }
      }
      return corners[corners.length - 1][1]
    },
  }
}

/** A wave of the given unit outline, height h, from tau0 lasting ms. The two ends and the peak are corners. */
function hump(tau0: number, ms: number, h: number, unit: (x: number) => number, peakAt?: number): Piece {
  const corners = [tau0, tau0 + ms]
  if (peakAt !== undefined) corners.splice(1, 0, tau0 + peakAt * ms)
  return { from: tau0, to: tau0 + ms, corners, at: tau => h * unit((tau - tau0) / ms) }
}

// ---- one beat ------------------------------------------------------------

/** The P wave of a beat in one lead. */
function pPieces(tau: number, lead: Lead, w: Waves): Piece[] {
  const dur = w.intervals_ms.p
  if (dur === null || lead.p === 0) return []
  const shape = lead.p_shape ?? w.shape.p
  if (shape === 'biphasic') {
    // Two half-sines back to back: the first part, then the terminal part of
    // the opposite sign (left atrial enlargement in V1), each to scale.
    const second = lead.p2_ms as number
    const first = dur - second
    return [hump(tau, first, lead.p, halfSine, 0.5), hump(tau + first, second, lead.p2 as number, halfSine, 0.5)]
  }
  const unit = pUnit(shape)
  return unit ? [hump(tau, dur, lead.p, unit, shape === 'notched' ? undefined : 0.5)] : []
}

/** The QRS, ST segment, T wave and U wave of a beat in one lead, all multiplied by the beat's scale. */
function ventricularPieces(tau: number, lead: Lead, w: Waves, scale: number, qrsScale: number): Piece[] {
  const iv = w.intervals_ms
  const qrs = iv.qrs as number, qt = iv.qt as number
  const st = (lead.st ?? 0) * scale
  const stShape = w.shape.st
  const j = jLevel(stShape, st)
  const out: Piece[] = []
  const corners = qrsCorners(lead, w, qrsScale * scale, j)
  // A negative scale (torsades) turns the deflections over; the sizes in the
  // data stay sizes, so the sign is applied to the corners here.
  out.push(polyline(tau, corners))

  const form = T_FORMS[w.shape.t]
  const gap = qt - qrs
  const tStart = tau + qt - form.share * gap
  const tEnd = tau + qt
  const t = lead.t * scale
  if (tStart > tau + qrs) {
    const a = tau + qrs, len = tStart - a
    out.push({ from: a, to: tStart, corners: [a, tStart], at: x => stLevel(stShape, st, (x - a) / len) })
  }
  // The ST level hands over to the baseline under the T wave, smoothly, so
  // the T wave still ends on the baseline at qt.
  const stEnd = stLevel(stShape, st, 1)
  const peakX = w.shape.t === 'notched' ? undefined : w.shape.t === 'normal' || w.shape.t === 'flat' ? 0.6 : w.shape.t === 'broad' ? 0.55 : 0.5
  out.push({
    from: tStart, to: tEnd,
    corners: peakX === undefined ? [tStart, tEnd] : [tStart, tStart + peakX * (tEnd - tStart), tEnd],
    at: x => {
      const u = (x - tStart) / (tEnd - tStart)
      return stEnd * (1 + Math.cos(Math.PI * u)) / 2 + t * form.unit(u)
    },
  })
  if (lead.u !== undefined && lead.u !== 0) {
    if (iv.u === undefined || iv.qu === undefined) throw new Error('a lead has u but the intervals have no U wave')
    out.push(hump(tau + iv.qu - iv.u, iv.u, lead.u * scale, halfSine, 0.5))
  }
  return out
}

// ---- the continuous waves ------------------------------------------------

/** The flutter, sine or fibrillation wave in this lead, as a function of tau, or null if the ECG has none. */
function continuousPiece(ecg: Ecg, lead: Lead, t0: number, t1: number): Piece | null {
  const rh = ecg.rhythm
  const f = lead.f
  // README "Timeline": continuous waves are functions of T = tau + start_ms.
  const T = (tau: number) => tau + rh.start_ms
  if (rh.flutter) {
    const fl = rh.flutter, period = fl.cycle_ms
    if (f === undefined) throw new Error(`${ecg.id}: flutter needs f in every lead`)
    // Slowly from -f/2 to +f/2 over 70% of each period, back quickly in 30%.
    const corners: number[] = []
    const k0 = Math.floor((T(t0) - fl.phase_ms) / period) - 1
    for (let k = k0; fl.phase_ms + k * period - rh.start_ms <= t1; k++) {
      const a = fl.phase_ms + k * period - rh.start_ms
      corners.push(a, a + 0.7 * period)
    }
    return {
      from: -Infinity, to: Infinity, corners: corners.filter(c => c >= t0 && c <= t1),
      at: tau => {
        const x = (((T(tau) - fl.phase_ms) % period) + period) % period / period
        return x < 0.7 ? -f / 2 + f * (x / 0.7) : f / 2 - f * ((x - 0.7) / 0.3)
      },
    }
  }
  if (rh.sine) {
    if (f === undefined) throw new Error(`${ecg.id}: the sine wave needs f in every lead`)
    const period = rh.sine.cycle_ms
    return { from: -Infinity, to: Infinity, corners: [], at: tau => f * Math.sin(2 * Math.PI * T(tau) / period) }
  }
  if (rh.fibrillation) {
    if (f === undefined) throw new Error(`${ecg.id}: fibrillation needs f in every lead`)
    // A fixed sum of sines (no random numbers): it runs on across cycles and
    // never repeats within the strip. `seed` is how build.py made it; unused.
    const cs = rh.fibrillation.components.map(c => ({ w: 2 * Math.PI / c.period_ms, amp: c.amp, ph: c.phase_deg * Math.PI / 180 }))
    return {
      from: -Infinity, to: Infinity, corners: [],
      at: tau => { const x = T(tau); let v = 0; for (const c of cs) v += c.amp * Math.sin(c.w * x + c.ph); return f * v },
    }
  }
  return null
}

// ---- one lead ------------------------------------------------------------

export interface LeadSignal { pieces: Piece[]; spikes: SpikeMark[] }

/**
 * Everything lead `name` records between t0 and t1. In the sine-wave rhythm
 * of severe hyperkalemia there are no separate waves, only the sine wave
 * (README: "draw ... in each lead and nothing else").
 */
export function leadSignal(ecg: Ecg, name: LeadName, t0: number, t1: number): LeadSignal {
  const own = ecg.leads[name]
  if (!own) throw new Error(`${ecg.id}: no lead ${name}`)
  const pieces: Piece[] = []
  const spikes: SpikeMark[] = []
  const wave = continuousPiece(ecg, own, t0, t1)
  if (!ecg.rhythm.sine) {
    const placed = placeBeats(ecg, t0, t1)
    for (const b of placed) pieces.push(...beatPieces(ecg, b, name))
    if (ecg.rhythm.pacing) {
      if (own.spike === undefined) throw new Error(`${ecg.id}: pacing needs a spike height in lead ${name}`)
      for (const b of placed) for (const s of b.spikes) spikes.push({ tau: s.tau, height: own.spike })
    }
  }
  if (wave) pieces.push(wave)
  return { pieces, spikes }
}

/** The pieces of one placed beat in one lead, from the waves its type names. */
export function beatPieces(ecg: Ecg, b: PlacedBeat, name: LeadName): Piece[] {
  const w = wavesOf(ecg, b.beat.type)
  const lead = w.leads[name]
  if (!lead) throw new Error(`${ecg.id}: beat type ${b.beat.type} has no lead ${name}`)
  const out: Piece[] = []
  if (b.p !== null) out.push(...pPieces(b.p, lead, w))
  if (b.qrs !== null) out.push(...ventricularPieces(b.qrs, lead, w, b.beat.scale, b.beat.qrsScale))
  return out
}

/** The height of the lead at one moment: the sum of every piece that covers it. */
export function valueAt(signal: LeadSignal, tau: number): number {
  let v = 0
  for (const p of signal.pieces) if (tau >= p.from && tau < p.to) v += p.at(tau)
  return v
}
