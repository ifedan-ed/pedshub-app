/**
 * The ECG lab's data, copied from the content workspace (lab/ecg) by
 * scripts/sync-ecg.py, which checks every field before it copies.
 *
 * Each file is its own chunk, fetched with import() when a page needs it:
 * the normal page never downloads the practice set, and none of it is in the
 * main bundle.
 */
import type { Ecg, Question } from '../ecg'

export interface Range { low: number; high: number; mean: number | null; note?: string }
export interface Band {
  id: string
  age: string
  answers_requested_band: string | null
  source: string
  heart_rate_bpm: Range
  qrs_axis_deg: Range
  pr_ms: Range
  qrs_duration_ms: { mean: number; upper_limit: number }
  qtc_ms: { range_tintinalli: { low: number; high: number }; upper_limit_harriet_lane: number; note?: string }
  v1: { r_mm: Range; s_mm: Range; r_s_ratio: Range; t_wave: { normal: string; drawn: string; source: string } }
  v6: { r_mm: Range; s_mm: Range; r_s_ratio: Range; q_upper_mm: number }
  q_lead_iii_upper_mm: number
  typical_ecg: Ecg
}
export interface NormalData { about: string; general: Record<string, { text: string; source: string }>; bands: Band[] }

export interface Lesion {
  id: string
  title: string
  article_id: number | null
  kit_lesions: string[]
  ecgs: Ecg[]
  findings: { finding: string; why: string; source: string }[]
  note?: string
}
export interface LesionData { about: string; lesions: Lesion[] }

export interface RhythmEntry {
  id: string
  title: string
  ecgs: Ecg[]
  recognition: string[]
  why: string
  management: string
  sources: string[]
  note?: string
}
export interface RhythmData { about: string; rhythms: RhythmEntry[] }

export interface Exercise { id: string; stem: string; ecg: Ecg; questions: Question[]; diagnosis: string; model_answer: string; note?: string }
export interface PracticeData { about: string; exercises: Exercise[] }

export const loadNormal = () => import('./data/normal-by-age.json').then(m => m.default as unknown as NormalData)
export const loadLesions = () => import('./data/lesions.json').then(m => m.default as unknown as LesionData)
export const loadRhythms = () => import('./data/rhythms.json').then(m => m.default as unknown as RhythmData)
export const loadPractice = () => import('./data/practice.json').then(m => m.default as unknown as PracticeData)
