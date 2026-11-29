/*
 * What the ECG lab's pages work out from the data, kept out of the React
 * components so it can be tested on its own: which entry and which ECG an
 * address names, what a lesion links to, the facts printed beside a trace
 * and the rows of the normal-values table. Nothing here draws.
 */
import type { Ecg } from '../ecg'
import type { Band, Lesion, NormalData, LesionData, RhythmData, PracticeData } from './data'

export const SECTIONS = [
  { id: 'normal', title: 'Normal by age' },
  { id: 'lesions', title: 'Lesions' },
  { id: 'rhythms', title: 'Rhythms' },
  { id: 'practice', title: 'Practice' },
] as const
export type SectionId = typeof SECTIONS[number]['id']

export function isSection(s: string | undefined): s is SectionId {
  return SECTIONS.some(x => x.id === s)
}

/**
 * The entry an address names and the ECG within it. No entry in the address
 * means the first one; an entry or ECG that does not exist is reported, not
 * replaced by another, so a broken link shows as broken.
 */
export function pick<T extends { id: string }>(entries: readonly T[], entryId: string | undefined, ecgs: (e: T) => Ecg[], ecgId: string | undefined):
  { entry: T | null; ecg: Ecg | null; missing: string | null } {
  if (!entries.length) return { entry: null, ecg: null, missing: null }
  const entry = entryId === undefined ? entries[0] : entries.find(e => e.id === entryId) ?? null
  if (!entry) return { entry: null, ecg: null, missing: entryId as string }
  const list = ecgs(entry)
  const ecg = ecgId === undefined ? list[0] : list.find(e => e.id === ecgId) ?? null
  if (!ecg) return { entry, ecg: null, missing: ecgId as string }
  return { entry, ecg, missing: null }
}

/**
 * What the ECG pages need of the cardiology lab's data: its index (the
 * hearts the explorer lists, kit/index.json) and the article titles
 * (kit/articles.json), both written by sync-heart-kit.py.
 */
export interface Catalogue {
  index: { groups: { entries: { lesion: string; title: string }[] }[] }
  articles: { titles: Record<string, string> }
}

/**
 * Where a lesion's ECG links: each heart-kit file the explorer lists (a
 * `sample-*` file is in the kit but not in the explorer, so it has no page
 * to open), and its article, named by the article's title where the lab
 * knows it.
 */
export function lesionLinks(lesion: Lesion, catalogue: Catalogue): { hearts: { name: string; title: string }[]; article: { id: number; title: string | null } | null } {
  const listed = new Map<string, string>()
  for (const g of catalogue.index.groups) for (const e of g.entries) listed.set(e.lesion, e.title)
  const hearts = lesion.kit_lesions.filter(n => listed.has(n)).map(name => ({ name, title: listed.get(name) as string }))
  const article = lesion.article_id === null ? null
    : { id: lesion.article_id, title: catalogue.articles.titles[String(lesion.article_id)] ?? null }
  return { hearts, article }
}

const ms = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v} ms`)
const deg = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v}°`)

/** The numbers the data states for an ECG, as label and value, for the panel beside the trace. */
export function facts(ecg: Ecg): [string, string][] {
  const iv = ecg.intervals_ms
  const rh = ecg.rhythm
  const out: [string, string][] = [
    ['Rhythm', rh.name],
    ['Rate', rh.atrial_rate_bpm !== null && rh.atrial_rate_bpm !== rh.ventricular_rate_bpm
      ? `${rh.ventricular_rate_bpm ?? '—'}/min (atria ${rh.atrial_rate_bpm})`
      : `${ecg.rate_bpm}/min`],
    ['PR', rh.pr_sequence_ms ? rh.pr_sequence_ms.map(v => (v === null ? 'blocked' : v)).join(', ') + ' ms' : ms(iv.pr)],
    ['QRS', ms(iv.qrs)],
    ['QT', ms(iv.qt)],
    ['QTc', ms(ecg.qtc_ms)],
    ['QRS axis', deg(ecg.axis_deg.qrs)],
  ]
  if (iv.qu !== undefined) out.splice(5, 0, ['QU', ms(iv.qu)])
  if (rh.pacing) out.push(['Pacing', rh.pacing.mode])
  return out
}

const range = (r: { low: number; high: number; mean: number | null }, unit = '') =>
  `${r.low}–${r.high}${unit}${r.mean === null ? '' : ` (mean ${r.mean})`}`

/** The normal-values table for one age band, as label and value. */
export function bandRows(b: Band): [string, string][] {
  return [
    ['Heart rate', range(b.heart_rate_bpm, '/min')],
    ['QRS axis', range(b.qrs_axis_deg, '°')],
    ['PR', range(b.pr_ms, ' ms')],
    ['QRS', `${b.qrs_duration_ms.mean} ms (up to ${b.qrs_duration_ms.upper_limit})`],
    ['QTc', `up to ${b.qtc_ms.upper_limit_harriet_lane} ms`],
    ['R in V1', range(b.v1.r_mm, ' mm')],
    ['S in V1', range(b.v1.s_mm, ' mm')],
    ['R/S in V1', range(b.v1.r_s_ratio)],
    ['T in V1', b.v1.t_wave.normal],
    ['R in V6', range(b.v6.r_mm, ' mm')],
    ['S in V6', range(b.v6.s_mm, ' mm')],
    ['R/S in V6', range(b.v6.r_s_ratio)],
    ['Q in V6', `up to ${b.v6.q_upper_mm} mm`],
    ['Q in III', `up to ${b.q_lead_iii_upper_mm} mm`],
  ]
}

/** One entry of a section as the pages list it: an id, a title and its ECGs. */
export interface SectionEntry { id: string; title: string; ecgs: Ecg[] }

/**
 * The entries of a section: an age band (titled by its age, its typical
 * ECG), a lesion, a rhythm or a practice exercise (titled by its trace).
 * Each keeps its own fields beside the three the pages pick by.
 */
export function entriesOf(section: SectionId, data: NormalData | LesionData | RhythmData | PracticeData | null): (SectionEntry & Record<string, unknown>)[] {
  if (!data) return []
  switch (section) {
    case 'normal': return (data as NormalData).bands.map(b => ({ ...b, title: b.age, ecgs: [b.typical_ecg] }))
    case 'lesions': return (data as LesionData).lesions as unknown as (SectionEntry & Record<string, unknown>)[]
    case 'rhythms': return (data as RhythmData).rhythms as unknown as (SectionEntry & Record<string, unknown>)[]
    case 'practice': return (data as PracticeData).exercises.map(x => ({ ...x, title: x.ecg.title, ecgs: [x.ecg] }))
  }
}
