/*
 * The ECG data as the content workspace writes it (lab/ecg/README.md there,
 * "The ECG object"). Amplitudes are mm at 10 mm/mV, times ms. The names are
 * the data's own, so a field can be looked up in that README by name.
 */

export const LEADS = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'] as const
export type LeadName = typeof LEADS[number]

export type PShape = 'normal' | 'peaked' | 'notched' | 'retrograde' | 'none'
export type LeadPShape = PShape | 'biphasic'
export type TShape = 'normal' | 'broad' | 'notched' | 'late' | 'peaked' | 'flat'
export type StShape = 'flat' | 'downsloping' | 'convex' | 'concave'

export interface Lead {
  p: number; q: number; r: number; s: number; t: number
  r2?: number; st?: number; q_ms?: number
  f?: number; u?: number
  p_shape?: LeadPShape; p2?: number; p2_ms?: number
  spike?: number
}

export interface Intervals {
  p: number | null; pr?: number | null; qrs: number | null; qt: number | null
  u?: number; qu?: number
}

export interface Shape {
  p: PShape; t: TShape; st: StShape
  qrs_terminal_ms?: number; delta_ms?: number
  /** `wide` is a label; `sine` marks the sine-wave ECG, drawn from rhythm.sine alone. */
  qrs?: 'wide' | 'sine'
}

export interface Vectors { p: number | null; qrs: number | null; t: number | null }

/** One kind of beat: the ECG's own waves, or an entry of beat_types. */
export interface Waves {
  intervals_ms: Intervals
  axis_deg: Vectors
  frontal_mm: Vectors
  shape: Shape
  leads: Record<LeadName, Lead>
}

export interface BeatType extends Waves { label: string }

export interface Spike { chamber: 'A' | 'V'; ms: number }

export interface Beat {
  label: string
  type: string
  p_ms: number | null
  qrs_ms: number | null
  scale?: number
  spikes?: Spike[]
}

export interface Rhythm {
  name: string
  regular: boolean
  atrial_rate_bpm: number | null
  ventricular_rate_bpm: number | null
  run_rate_bpm?: number
  av_relation: string
  cycle_ms: number
  start_ms: number
  p_times_ms: number[]
  qrs_times_ms: number[]
  beats?: Beat[]
  pr_sequence_ms?: (number | null)[]
  rr_sequence_ms?: number[]
  rp_ms?: number
  qrs_scale?: number[]
  flutter?: { rate_per_min: number; cycle_ms: number; phase_ms: number }
  sine?: { rate_per_min: number; cycle_ms: number }
  fibrillation?: { seed: number; rate_per_min: number; components: { period_ms: number; amp: number; phase_deg: number }[] }
  pacing?: { mode: string; rate_per_min: number; av_delay_ms: number | null }
}

export interface Ecg extends Waves {
  id: string
  title: string
  age: { label: string; days: number }
  rate_bpm: number
  qtc_ms: number | null
  rhythm: Rhythm
  chosen?: string
  beat_types?: Record<string, BeatType>
}

/** A measurement point on the drawn strip (practice.json `from`/`to`). */
export type MarkPoint = 'p_onset' | 'p_end' | 'qrs_onset' | 'qrs_end' | 't_end' | 'u_end'

export interface Mark {
  what: 'pr' | 'p' | 'qrs' | 'qt' | 'qu' | 'rr' | 'pp' | 'count' | 'axis'
  lead?: LeadName
  beat?: number
  beat_type?: string
  span?: number
  p_wave?: number
  from?: MarkPoint
  to?: MarkPoint
  from_ms?: number
  to_ms?: number
  complexes?: number
  leads?: LeadName[]
}

export interface Question {
  id: string
  prompt: string
  answer: string | number | number[]
  working: string
  unit?: 'ms' | 'per minute' | 'degrees'
  /** [low, high]; for a list answer, one [low, high] pair per value, in order. */
  accept?: [number, number] | [number, number][]
  measure?: Mark[]
}
