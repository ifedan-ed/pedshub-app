import { COLUMN_MS, STRIP_MS } from './timeline'
import { traceLead } from './trace'
import type { TracePoint } from './trace'
import type { Ecg, LeadName } from './types'

/*
 * ECG paper and where each lead goes on it. Everything is in millimetres of
 * paper: 25 mm/s (40 ms a millimetre) across and 10 mm/mV up, the data's own
 * units, so a drawing is to scale whatever size the screen shows it at, and a
 * small square is always 1 mm by 1 mm.
 *
 * The output is data (path strings and positions), not SVG: svg.ts writes it
 * for the website, and an app can hand the same paths to react-native-svg.
 */

export const MS_PER_MM = 40
/** Left margin of each row: the 1 mV calibration pulse (10 mm tall, 200 ms = 5 mm wide) sits in it. */
export const CAL_MM = 10
const LABEL_ROOM = 5
const MIN_UP = 15
const MIN_DOWN = 5
const MARGIN = 2

/** The standard page: three rows, four columns of 2.5 s each. */
export const TWELVE_LEAD_ROWS: LeadName[][] = [
  ['I', 'aVR', 'V1', 'V4'],
  ['II', 'aVL', 'V2', 'V5'],
  ['III', 'aVF', 'V3', 'V6'],
]

/** One stretch of one lead on the paper. */
export interface TraceRun {
  lead: LeadName
  /** Recording time at the left and right end, ms. */
  t0: number
  t1: number
  /** Paper x of t0 and the baseline's y, mm. */
  x0: number
  baseline: number
  /** SVG path data in paper mm (y grows downward). */
  d: string
}

/** A row of the paper, for a page that maps a tap to a moment: x0 is t0, and 1 mm is 40 ms. */
export interface PaperRow {
  leads: LeadName[]
  t0: number
  t1: number
  x0: number
  top: number
  bottom: number
  baseline: number
  /** Which row of the page: 0 to 2 for the leads, 3 for the rhythm strip on the 12-lead page. */
  index: number
  /** Whether this row is a rhythm strip (one lead across the whole width). */
  strip: boolean
}

export interface Label { x: number; y: number; text: string }

export interface EcgDrawing {
  id: string
  title: string
  kind: 'twelve-lead' | 'strip'
  width: number
  height: number
  runs: TraceRun[]
  rows: PaperRow[]
  labels: Label[]
  /** The calibration pulses, one per row. */
  calibration: string
  /** Short marks where one lead hands over to the next in a row. */
  ticks: string
}

/** A number for path data: 3 decimals across (0.04 ms), never "-0". */
function n(x: number): string {
  const s = (Math.round(x * 1000) / 1000).toString()
  return s === '-0' ? '0' : s
}

/**
 * Points dropped where the line runs straight through them (the flat
 * baseline between beats, the straight sides of a QRS). Only exactly
 * collinear points go, so every corner and every curve stays where it was.
 */
function simplify(points: TracePoint[]): TracePoint[] {
  if (points.length < 3) return points
  const out: TracePoint[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, ay] = out[out.length - 1], [bx, by] = points[i], [cx, cy] = points[i + 1]
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (Math.abs(cross) > 1e-9 || bx === ax || bx === cx) out.push(points[i])
  }
  out.push(points[points.length - 1])
  return out
}

function pathOf(points: TracePoint[], t0: number, x0: number, baseline: number): string {
  let d = ''
  for (const [t, v] of simplify(points)) d += `${d ? 'L' : 'M'}${n(x0 + (t - t0) / MS_PER_MM)} ${n(baseline - v)}`
  return d
}

/** Room above and below a baseline for traces that reach `max` and `min` mm, in whole large squares. */
function room(max: number, min: number): { up: number; down: number } {
  const five = (x: number) => Math.ceil(x / 5) * 5
  return { up: Math.max(MIN_UP, five(max + LABEL_ROOM)), down: Math.max(MIN_DOWN, five(-min + MARGIN)) }
}

/** The 1 mV pulse at the left of a row. */
function calPulse(baseline: number): string {
  return `M0 ${n(baseline)}H2.5V${n(baseline - 10)}H7.5V${n(baseline)}H${CAL_MM}`
}

/**
 * The standard 12-lead page: rows I/aVR/V1/V4, II/aVL/V2/V5, III/aVF/V3/V6,
 * each column 2.5 s of the one recording (column k is 2.5k to 2.5(k + 1)
 * s), and beneath them lead II for the whole 10 s. The rows are as tall as
 * their own traces need, in whole large squares, with each baseline on a
 * heavy line, so traces never run into the row above.
 */
export function twelveLead(ecg: Ecg): EcgDrawing {
  const columns = STRIP_MS / COLUMN_MS
  const width = CAL_MM + STRIP_MS / MS_PER_MM
  const rowsTraced = TWELVE_LEAD_ROWS.map(leads => leads.map((lead, k) => ({ lead, t0: k * COLUMN_MS, t1: (k + 1) * COLUMN_MS, trace: traceLead(ecg, lead, k * COLUMN_MS, (k + 1) * COLUMN_MS) })))
  const strip = traceLead(ecg, 'II', 0, STRIP_MS)
  const all = [...rowsTraced, [{ lead: 'II' as LeadName, t0: 0, t1: STRIP_MS, trace: strip }]]
  const runs: TraceRun[] = []
  const rows: PaperRow[] = []
  const labels: Label[] = []
  let calibration = ''
  let ticks = ''
  let top = 0
  all.forEach((row, index) => {
    const max = Math.max(...row.map(r => r.trace.max), 10)
    const min = Math.min(...row.map(r => r.trace.min))
    const { up, down } = room(max, min)
    const baseline = top + up
    const isStrip = index === TWELVE_LEAD_ROWS.length
    for (const r of row) {
      const x0 = CAL_MM + r.t0 / MS_PER_MM
      runs.push({ lead: r.lead, t0: r.t0, t1: r.t1, x0, baseline, d: pathOf(r.trace.points, r.t0, x0, baseline) })
      labels.push({ x: x0 + 1, y: top + 4, text: r.lead })
    }
    for (let k = 1; !isStrip && k < columns; k++) {
      const x = CAL_MM + (k * COLUMN_MS) / MS_PER_MM
      ticks += `M${n(x)} ${n(baseline - 2.5)}V${n(baseline + 2.5)}`
    }
    calibration += calPulse(baseline)
    rows.push({ leads: row.map(r => r.lead), t0: 0, t1: STRIP_MS, x0: CAL_MM, top, bottom: top + up + down, baseline, index, strip: isStrip })
    top += up + down
  })
  return { id: ecg.id, title: ecg.title, kind: 'twelve-lead', width, height: top, runs, rows, labels, calibration, ticks }
}

/** One lead as a strip from t0 to t1 ms (by default lead II for the full 10 s, the rhythm strip). */
export function strip(ecg: Ecg, lead: LeadName = 'II', t0 = 0, t1 = STRIP_MS): EcgDrawing {
  if (!(t1 > t0)) throw new Error('a strip needs t1 after t0')
  const trace = traceLead(ecg, lead, t0, t1)
  const { up, down } = room(Math.max(trace.max, 10), trace.min)
  const baseline = up
  const width = CAL_MM + Math.ceil((t1 - t0) / MS_PER_MM / 5) * 5
  return {
    id: ecg.id, title: ecg.title, kind: 'strip', width, height: up + down,
    runs: [{ lead, t0, t1, x0: CAL_MM, baseline, d: pathOf(trace.points, t0, CAL_MM, baseline) }],
    rows: [{ leads: [lead], t0, t1, x0: CAL_MM, top: 0, bottom: up + down, baseline, index: 0, strip: true }],
    labels: [{ x: CAL_MM + 1, y: 4, text: lead }],
    calibration: calPulse(baseline),
    ticks: '',
  }
}

/** Paper x (mm) of a moment on a row. */
export function xAt(row: PaperRow, tau: number): number {
  return row.x0 + (tau - row.t0) / MS_PER_MM
}

/** The moment (ms) under paper x on a row, kept inside the row's time. */
export function tauAt(row: PaperRow, x: number): number {
  return Math.min(row.t1, Math.max(row.t0, row.t0 + (x - row.x0) * MS_PER_MM))
}

/** The grid: 1 mm lines and, heavier, every fifth (5 mm, 200 ms and 0.5 mV). */
export function paperGrid(width: number, height: number): { small: string; large: string } {
  let small = '', large = ''
  for (let x = 0; x <= width + 1e-9; x++) (x % 5 ? (small += `M${x} 0V${n(height)}`) : (large += `M${x} 0V${n(height)}`))
  for (let y = 0; y <= height + 1e-9; y++) (y % 5 ? (small += `M0 ${y}H${n(width)}`) : (large += `M0 ${y}H${n(width)}`))
  return { small, large }
}
