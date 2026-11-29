/**
 * The ECG drawer: an ECG drawn by code from the parameters in the content
 * workspace's lab/ecg data (copied into src/lab/ecglab/data), never a
 * picture. Waves land exactly where the data puts them, so a learner who
 * measures a PR interval on the paper gets the data's number.
 *
 * Self-contained on purpose: no DOM, no React, no fetch, so the Expo app can
 * use it unchanged. Four layers, one file each:
 *
 *   timeline.ts  which beat happens when (cycle, start_ms, beats, the strip's count)
 *   waves.ts     what each beat looks like in a lead (P, QRS, ST, T, U, flutter, AF, spikes)
 *   trace.ts     a lead sampled into points, with every corner exact
 *   layout.ts    paper, the 12-lead page and single strips, in millimetres
 *
 *   const page = twelveLead(ecg)                          // data: runs, rows, labels
 *   const svg = ecgSvg(page, { theme: ECG_DARK })         // markup for the web
 *   const ii = strip(ecg, 'II', 0, 10000)                 // one lead
 *
 * practice.ts marks a measurement against the data's accept range.
 * docs/lab.md describes the API.
 */
export { LEADS } from './types'
export type { Ecg, Lead, LeadName, Mark, MarkPoint, Question, Waves, BeatType, Rhythm, Beat } from './types'
export { STRIP_MS, COLUMN_MS, cycleBeats, placeBeats, stripEvents, tauOf, wavesOf } from './timeline'
export type { CycleBeat, PlacedBeat, StripComplex, StripP } from './timeline'
export { leadSignal, valueAt, qrsCorners } from './waves'
export { traceLead, STEP_MS } from './trace'
export type { LeadTrace, TracePoint } from './trace'
export { twelveLead, strip, paperGrid, xAt, tauAt, MS_PER_MM, CAL_MM, TWELVE_LEAD_ROWS } from './layout'
export type { EcgDrawing, PaperRow, TraceRun, Label } from './layout'
export { ecgSvg } from './svg'
export type { EcgSvgOptions } from './svg'
export { ECG_LIGHT, ECG_DARK } from './theme'
export type { EcgTheme } from './theme'
export { grade, gradeEach, caliperReading, caliperValue, markSpan, axisFromLeads, netQrs, parseAnswer } from './practice'
export type { Grade } from './practice'
