import { stripEvents, wavesOf } from './timeline'
import type { StripComplex } from './timeline'
import type { Ecg, Lead, Mark, MarkPoint, Question } from './types'
import { MS_PER_MM } from './layout'

/*
 * Reading practice: where the data's measurements sit on the drawn strip,
 * what a learner's calipers read, and whether an answer is inside the range
 * the data accepts. No tolerance of its own: a question with no `accept`
 * range is shown with its answer and not marked.
 */

export type Grade = 'right' | 'wrong' | 'unmarked'

const inside = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi

/**
 * Right if inside the data's accept range (both ends included); unmarked if
 * the data gives no range. A list answer (the PR of each beat of a
 * Wenckebach group) is right only when every value is inside its own pair.
 */
export function grade(q: Question, value: number | number[]): Grade {
  if (!q.accept) return 'unmarked'
  if (Array.isArray(value)) {
    const pairs = q.accept as [number, number][]
    if (!Array.isArray(q.answer) || pairs.length !== value.length) throw new Error(`question ${q.id}: ${value.length} values for ${pairs.length} ranges`)
    return value.every((v, i) => inside(v, pairs[i])) ? 'right' : 'wrong'
  }
  if (Array.isArray(q.answer)) throw new Error(`question ${q.id} takes a list of values`)
  return inside(value, q.accept as [number, number]) ? 'right' : 'wrong'
}

/** Whether each value of a list answer is inside its own pair, for showing which ones missed. */
export function gradeEach(q: Question, values: number[]): boolean[] {
  const pairs = (q.accept ?? []) as [number, number][]
  return values.map((v, i) => (pairs[i] ? inside(v, pairs[i]) : false))
}

/** What a pair of calipers spanning `ms` reads: the interval, in small squares, and as a rate. */
export function caliperReading(ms: number): { ms: number; squares: number; rate: number } {
  const span = Math.abs(ms)
  return { ms: Math.round(span), squares: Math.round(span / MS_PER_MM * 10) / 10, rate: span > 0 ? Math.round(60000 / span) : 0 }
}

/**
 * The value calipers give for a question: the interval itself for ms, one
 * interval's rate for "per minute". Degrees are read from the leads, not
 * measured across, so calipers give nothing.
 */
export function caliperValue(q: Question, ms: number): number | null {
  const r = caliperReading(ms)
  if (q.unit === 'ms') return r.ms
  if (q.unit === 'per minute') return r.ms > 0 ? r.rate : null
  return null
}

/** The P wave that belongs to a complex: its beat's own, or (no beats) the last P wave before it. */
function pOf(ecg: Ecg, c: StripComplex, pWaves: { tau: number }[]): number | null {
  if (ecg.rhythm.beats) return c.p
  const before = pWaves.filter(p => p.tau < c.tau)
  return before.length ? before[before.length - 1].tau : null
}

/** A named point of a complex on the strip, ms of recording time, from the drawer's own events. */
function pointOf(ecg: Ecg, c: StripComplex, point: MarkPoint, pWaves: { tau: number }[]): number {
  const iv = wavesOf(ecg, c.type).intervals_ms
  const need = (v: number | null | undefined, what: string) => {
    if (v === null || v === undefined) throw new Error(`${ecg.id}: complex ${c.index} has no ${what}`)
    return v
  }
  switch (point) {
    case 'qrs_onset': return c.tau
    case 'qrs_end': return c.tau + need(iv.qrs, 'QRS duration')
    case 't_end': return c.tau + need(iv.qt, 'QT')
    case 'u_end': return c.tau + need(iv.qu, 'QU')
    case 'p_onset': return need(pOf(ecg, c, pWaves), 'P wave')
    case 'p_end': return need(pOf(ecg, c, pWaves), 'P wave') + need(iv.p, 'P duration')
  }
}

/**
 * Where a mark's two ends fall on the strip, worked out from the rhythm
 * rather than read from the mark's from_ms/to_ms: the tests hold the two
 * equal, which is what makes the worked answer's calipers land on the waves.
 */
export function markSpan(ecg: Ecg, m: Mark): { from: number; to: number } {
  const { complexes, pWaves } = stripEvents(ecg)
  const complex = (i: number | undefined) => {
    const c = i === undefined ? undefined : complexes[i]
    if (!c) throw new Error(`${ecg.id}: no complex ${i} on the strip`)
    return c
  }
  switch (m.what) {
    case 'axis': throw new Error('an axis mark has no span')
    case 'count': return { from: m.from_ms as number, to: m.to_ms as number }
    case 'pp': {
      const a = pWaves[m.p_wave as number], b = pWaves[(m.p_wave as number) + (m.span ?? 1)]
      if (!a || !b) throw new Error(`${ecg.id}: no P wave ${m.p_wave} on the strip`)
      return { from: a.tau, to: b.tau }
    }
    case 'rr': return { from: complex(m.beat).tau, to: complex((m.beat as number) + (m.span ?? 1)).tau }
    default: {
      const c = complex(m.beat)
      return { from: pointOf(ecg, c, m.from as MarkPoint, pWaves), to: pointOf(ecg, c, m.to as MarkPoint, pWaves) }
    }
  }
}

/** Net QRS of a lead, mm: r + r2 - q - s. */
export function netQrs(lead: Lead): number {
  return lead.r + (lead.r2 ?? 0) - lead.q - lead.s
}

/**
 * The frontal QRS axis the drawn limb leads give, degrees: atan2(aVF x
 * 2/sqrt3, I). The 2/sqrt3 undoes the augmented leads' 0.87 (README "How the
 * leads are derived").
 */
export function axisFromLeads(ecg: Ecg, type = 'base'): number {
  const leads = wavesOf(ecg, type).leads
  return Math.atan2(netQrs(leads.aVF) * 2 / Math.sqrt(3), netQrs(leads.I)) * 180 / Math.PI
}

/** The numbers a typed answer can be: "120", "-30", "+90", "1 600"; null if it is not one number. */
export function parseAnswer(text: string): number | null {
  const s = text.replace(/[\s,]/g, '').replace(/^\+/, '').replace(/°$/, '')
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}
