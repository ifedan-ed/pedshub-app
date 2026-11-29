import type { Beat, Ecg, Waves } from './types'

/*
 * Time on an ECG: which beat happens when (README "Rhythm", "Beats" and
 * "Timeline"). Nothing here knows how a wave looks; waves.ts draws a beat
 * once this file has said where it falls.
 *
 * Two clocks. Cycle time c runs from 0 to rhythm.cycle_ms and is what the
 * data lists. Recording time tau is measured from the left edge of the strip:
 * an event at cycle time c in repetition n is at tau = n * cycle_ms + c -
 * start_ms. Every lead of the 12-lead page and the rhythm strip are cut from
 * this one tau axis, so a beat in column 2 is the same beat as the one below
 * it on the strip.
 */

/** The rhythm strip runs 10 seconds; the 12-lead page shows the same 10 seconds in four columns. */
export const STRIP_MS = 10000
export const COLUMN_MS = 2500

/** One beat of the cycle with every optional field settled. */
export interface CycleBeat {
  label: string
  type: string
  p_ms: number | null
  qrs_ms: number | null
  /** Multiplier for the whole ventricular part (torsades); 1 when absent. */
  scale: number
  /** Multiplier for the QRS deflections only (electrical alternans, rhythm.qrs_scale); 1 when absent. */
  qrsScale: number
  spikes: { chamber: 'A' | 'V'; ms: number }[]
}

/** A beat placed on the recording: its P, QRS and spikes in tau, ms from the strip's left edge. */
export interface PlacedBeat {
  beat: CycleBeat
  /** Which repetition of the cycle (0 is the one the recording starts in). */
  n: number
  p: number | null
  qrs: number | null
  spikes: { chamber: 'A' | 'V'; tau: number }[]
}

/**
 * The beats of one cycle. With `rhythm.beats` that list is the authority; an
 * ECG without it is read as the README says: one P-only beat per entry of
 * p_times_ms and one QRS-only beat per entry of qrs_times_ms, all of the base
 * type. A P wave and the QRS it conducts to are then separate "beats", which
 * draws the same trace and keeps one code path.
 */
export function cycleBeats(ecg: Ecg): CycleBeat[] {
  const rh = ecg.rhythm
  if (rh.beats) {
    return rh.beats.map((b: Beat) => {
      if (b.type !== 'base' && !ecg.beat_types?.[b.type]) throw new Error(`${ecg.id}: beat type ${b.type} is not defined`)
      return { label: b.label, type: b.type, p_ms: b.p_ms, qrs_ms: b.qrs_ms, scale: b.scale ?? 1, qrsScale: 1, spikes: b.spikes ?? [] }
    })
  }
  const scales = rh.qrs_scale
  if (scales && scales.length !== rh.qrs_times_ms.length) throw new Error(`${ecg.id}: one qrs_scale per QRS of the cycle`)
  return [
    ...rh.p_times_ms.map(t => ({ label: 'sinus', type: 'base', p_ms: t, qrs_ms: null, scale: 1, qrsScale: 1, spikes: [] })),
    ...rh.qrs_times_ms.map((t, i) => ({ label: 'sinus', type: 'base', p_ms: null, qrs_ms: t, scale: 1, qrsScale: scales ? scales[i] : 1, spikes: [] })),
  ]
}

/** The waves a beat of this type is drawn with: the ECG's own for `base`, else its beat_types entry. */
export function wavesOf(ecg: Ecg, type: string): Waves {
  if (type === 'base') return ecg
  const bt = ecg.beat_types?.[type]
  if (!bt) throw new Error(`${ecg.id}: beat type ${type} is not defined`)
  return bt
}

/** Recording time of cycle time c in repetition n. */
export function tauOf(ecg: Ecg, n: number, c: number): number {
  return n * ecg.rhythm.cycle_ms + c - ecg.rhythm.start_ms
}

/** How long after its own onset a beat's P and ventricular parts can still be on the paper. */
function reach(w: Waves): { p: number; v: number } {
  const iv = w.intervals_ms
  return { p: iv.p ?? 0, v: Math.max(iv.qt ?? 0, iv.qu ?? 0, iv.qrs ?? 0) }
}

/**
 * Every repetition of every beat that touches the window [t0, t1): a T wave
 * that began before the window still runs on into it, and a P wave that
 * starts inside it is kept even if its QRS falls after.
 */
export function placeBeats(ecg: Ecg, t0: number, t1: number): PlacedBeat[] {
  const cyc = ecg.rhythm.cycle_ms
  const beats = cycleBeats(ecg)
  let longest = 0
  for (const b of beats) {
    const r = reach(wavesOf(ecg, b.type))
    longest = Math.max(longest, r.p, r.v)
  }
  const first = Math.floor((t0 - longest + ecg.rhythm.start_ms) / cyc) - 1
  const last = Math.ceil((t1 + ecg.rhythm.start_ms) / cyc) + 1
  const out: PlacedBeat[] = []
  for (let n = first; n <= last; n++) {
    for (const beat of beats) {
      const r = reach(wavesOf(ecg, beat.type))
      const p = beat.p_ms === null ? null : tauOf(ecg, n, beat.p_ms)
      const qrs = beat.qrs_ms === null ? null : tauOf(ecg, n, beat.qrs_ms)
      const spikes = beat.spikes.map(s => ({ chamber: s.chamber, tau: tauOf(ecg, n, s.ms) }))
      const inside = (from: number | null, len: number) => from !== null && from < t1 && from + len >= t0
      if (inside(p, r.p) || inside(qrs, r.v) || spikes.some(s => s.tau >= t0 && s.tau < t1)) {
        out.push({ beat, n, p, qrs, spikes })
      }
    }
  }
  return out
}

/** A QRS complex on the 10-second strip, counted from 0 at the left as practice.json counts them. */
export interface StripComplex { index: number; tau: number; type: string; label: string; p: number | null }
/** A P wave on the strip, counted the same way. */
export interface StripP { index: number; tau: number; type: string }

/**
 * The P waves and QRS complexes whose onset falls on the strip (0 <= tau <
 * 10 s), in order. practice.json names its marks by these positions ("beat
 * 1", "p_wave 0"), so the marking and the drawing must count alike.
 */
export function stripEvents(ecg: Ecg): { complexes: StripComplex[]; pWaves: StripP[] } {
  const placed = placeBeats(ecg, 0, STRIP_MS)
  const complexes = placed
    .filter(b => b.qrs !== null && b.qrs >= 0 && b.qrs < STRIP_MS)
    .sort((a, b) => (a.qrs as number) - (b.qrs as number))
    .map((b, index) => ({ index, tau: b.qrs as number, type: b.beat.type, label: b.beat.label, p: b.p }))
  const pWaves = placed
    .filter(b => b.p !== null && b.p >= 0 && b.p < STRIP_MS)
    .sort((a, b) => (a.p as number) - (b.p as number))
    .map((b, index) => ({ index, tau: b.p as number, type: b.beat.type }))
  return { complexes, pWaves }
}
