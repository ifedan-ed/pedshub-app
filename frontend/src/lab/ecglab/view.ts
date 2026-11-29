/**
 * What the ECG pages work out for the paper and the practice questions,
 * apart from the components that draw them, so the website (EcgPaper,
 * PracticeView) and the app's ECG screens share one rule for each: where a
 * sideways scroll settles, what a caliper tap does, where the worked
 * answer's marks are drawn and how an answer reads back. Nothing here draws.
 */
import { CAL_MM, COLUMN_MS, MS_PER_MM, xAt } from '../ecg'
import type { EcgDrawing, Grade, Mark, Question } from '../ecg'

/**
 * Where a sideways scroll of the paper settles, in paper mm: the start of
 * each 2.5 s column of a 12-lead page (one column at a time on a phone);
 * a strip has only its start.
 */
export function snapsMm(drawing: EcgDrawing): number[] {
  if (drawing.kind !== 'twelve-lead') return [0]
  return [0, 1, 2, 3].map(k => (k === 0 ? 0 : CAL_MM + (k * COLUMN_MS) / MS_PER_MM))
}

/** The calipers: each end a moment in ms of the one recording, or null before it is set. */
export interface Calipers { a: number | null; b: number | null }
export const NO_CALIPERS: Calipers = Object.freeze({ a: null, b: null })

/** A tap at a moment: the first point, then the second; a third tap starts again. */
export function caliperTap(c: Calipers, tau: number): Calipers {
  return c.a === null || c.b !== null ? { a: tau, b: null } : { a: c.a, b: tau }
}

/** The span the calipers measure, in ms (signed), or null until both ends are set. */
export function caliperSpan(c: Calipers): number | null {
  return c.a !== null && c.b !== null ? c.b - c.a : null
}

/**
 * The data's marks for the answered questions as shapes in paper mm: an
 * interval as two dashed ends and a bar on the rhythm strip, an axis as
 * outlines of lead I (row 0, column 0) and aVF (row 2, column 1). A count
 * has nothing to draw.
 */
export type MarkShape =
  | { kind: 'box'; x: number; y: number; width: number; height: number }
  | { kind: 'span'; x1: number; x2: number; top: number; bottom: number; bar: number }
export function markShapes(drawing: EcgDrawing, marks: readonly Mark[]): MarkShape[] {
  const strip = drawing.rows.find(r => r.strip)
  const out: MarkShape[] = []
  for (const m of marks) {
    if (m.what === 'axis') {
      for (const [row, k] of [[0, 0], [2, 1]]) {
        const r = drawing.rows[row]
        if (r) out.push({ kind: 'box', x: xAt(r, k * COLUMN_MS), y: r.top + 0.5, width: COLUMN_MS / MS_PER_MM, height: r.bottom - r.top - 1 })
      }
    } else if (m.what !== 'count' && strip && m.from_ms !== undefined && m.to_ms !== undefined) {
      out.push({ kind: 'span', x1: xAt(strip, m.from_ms), x2: xAt(strip, m.to_ms), top: strip.top + 1, bottom: strip.bottom, bar: strip.bottom - 2 })
    }
  }
  return out
}

/** A learner's work on one question: the typed boxes, the mark, which list values missed, and whether the answer is open. */
export interface AnswerState { texts: string[]; result: Grade | null; each: boolean[] | null; open: boolean }
export const freshAnswer = (): AnswerState => ({ texts: [], result: null, each: null, open: false })

/** How many boxes a question takes: one per value of a list answer, else one. */
export const boxesOf = (q: Question): number => (Array.isArray(q.answer) ? q.answer.length : 1)

/** Whether a question is measured and marked: it has a unit and an accept range. Any other shows its answer on request. */
export const isMeasured = (q: Question): boolean => Boolean(q.unit && q.accept)

/**
 * The box the calipers' reading goes into: the first empty one (the one in
 * focus order a learner is filling), or the last if all are filled.
 */
export function fillIndex(texts: readonly string[]): number {
  const empty = texts.findIndex(t => t === '')
  return empty === -1 ? texts.length - 1 : empty
}

/** The unit as written after a box. */
export const unitText = (q: Question): string => (q.unit === 'degrees' ? '°' : q.unit === 'per minute' ? '/min' : q.unit ?? '')

/** A value with its unit, as the answer reads back. */
export const withUnit = (v: string | number, q: Question): string =>
  (q.unit === 'degrees' ? `${v}°` : q.unit ? `${v} ${q.unit}` : String(v))

/** The accepted range in words, or null when the data gives none. */
export function acceptText(q: Question): string | null {
  if (!q.accept) return null
  return Array.isArray(q.answer)
    ? (q.accept as [number, number][]).map(([lo, hi]) => `${lo} to ${hi}`).join('; ')
    : `${(q.accept as [number, number])[0]} to ${(q.accept as [number, number])[1]}`
}

/** What the learner gave, each value of a list that missed marked with a cross. */
export function givenText(q: Question, state: AnswerState): string {
  const list = Array.isArray(q.answer)
  return state.texts.map((t, i) => `${t}${list && state.each && !state.each[i] ? ' ✗' : ''}`).join(', ')
}

/** The model answer as it reads. */
export const answerText = (q: Question): string => withUnit(Array.isArray(q.answer) ? q.answer.join(', ') : q.answer, q)
