/**
 * The lab's bedside cases (lab/cases.json in the content workspace, copied
 * into kit/cases.json by scripts/sync-lab-cases.py; the schema is
 * lab/cases.md there): which picture a step draws, the inputs a model step
 * opens at, how an answer is marked, and when a step may name what it
 * shows.
 *
 * No React and no DOM, like the drawer and the models: the case page holds
 * the answers and asks this module what to show.
 *
 * Naming the picture: lesion and ECG files carry titles that give the
 * diagnosis away ("Tricuspid atresia at 2 weeks: left axis ..."), and a
 * step often asks for that diagnosis. So a step's picture goes without its
 * names (title, description, links, the facts beside a trace) until every
 * question of the step has been answered; `revealed` is that rule, and the
 * neutral names below stand in until then.
 */
import type { Ecg } from '../ecg'
import type { Model, ModelBinding, Inputs, Values } from './models'
import { bindingFor, startInputs } from './models'

export type CaseState =
  | { lesion: string }
  | { model: string; lesion: string; inputs: Record<string, number>; expect?: Record<string, number> }
  | { ecg: string }
  | { operation: string; step: number }

export interface CaseQuestion { stem: string; choices: string[]; answer: number; explanation: string }
export interface CaseStep { title: string; prompt: string; state: CaseState; questions: CaseQuestion[] }
export interface Case { id: string; title: string; articles: number[]; summary: string; steps: CaseStep[] }
export interface CasesFile { about: string; cases: Case[] }

/** What stands in for a picture's own names until its step is answered. */
export const NEUTRAL = Object.freeze({
  heart: Object.freeze({ title: 'Heart', alt: 'Schematic of the heart for this step.' }),
  ecg: 'ECG',
})

export type StateKind = 'lesion' | 'model' | 'ecg' | 'operation'

/** Which of the four kinds a state is. The sync script admits nothing else. */
export function stateKind(state: CaseState): StateKind {
  if ('model' in state) return 'model'
  if ('ecg' in state) return 'ecg'
  if ('operation' in state) return 'operation'
  if ('lesion' in state) return 'lesion'
  throw new Error(`a state is a lesion, a model, an ECG or an operation step: ${JSON.stringify(state)}`)
}

export function findCase(file: CasesFile, id: string): Case | null {
  return file.cases.find(c => c.id === id) || null
}

/**
 * The step a "?step=" value names, counted from 1 as a reader counts. A
 * missing value is the first step; anything that is not one of the steps is
 * null, so the page can say so rather than quietly show another.
 */
export function stepIndex(c: Case, raw: string | null): number | null {
  if (raw === null || raw === '') return 0
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return n >= 1 && n <= c.steps.length ? n - 1 : null
}

/** A model step's binding and the inputs it opens at: the binding's start, then the case's inputs. */
export function modelStart(model: Model, state: { lesion: string; inputs: Record<string, number> }):
  { binding: ModelBinding; inputs: Inputs } {
  const binding = bindingFor(model, state.lesion)
  if (!binding) throw new Error(`model ${model.id} has no binding for ${state.lesion}`)
  return { binding, inputs: { ...startInputs(model, binding), ...state.inputs } }
}

/**
 * The quoted numbers a model step's prompt gives ("expect") that the model
 * does not reproduce: a whole number must match within half a unit, a
 * decimal within 0.05 (lab/cases.md). Empty when the prompt is honest.
 */
export function expectMisses(values: Values, expect: Record<string, number> = {}): string[] {
  return Object.entries(expect).filter(([k, want]) => {
    const got = values[k]
    if (typeof got !== 'number') return true
    return Math.abs(got - want) > (Number.isInteger(want) ? 0.5 : 0.05)
  }).map(([k, want]) => `${k}: prompt ${want}, model ${values[k]}`)
}

/** Every drawable ECG in the ECG data, by id: the four files the ECG lab reads. */
export interface EcgFiles {
  normal: { bands: { typical_ecg: Ecg }[] }
  lesions: { lesions: { ecgs: Ecg[] }[] }
  rhythms: { rhythms: { ecgs: Ecg[] }[] }
  practice: { exercises: { ecg: Ecg }[] }
}
export function ecgIndex(files: EcgFiles): Map<string, Ecg> {
  const all = [
    ...files.normal.bands.map(b => b.typical_ecg),
    ...files.lesions.lesions.flatMap(l => l.ecgs),
    ...files.rhythms.rhythms.flatMap(r => r.ecgs),
    ...files.practice.exercises.map(x => x.ecg),
  ]
  return new Map(all.map(e => [e.id, e]))
}

/** The learner's choices in one case: step index, then question index, to the choice made. */
export type Answers = Readonly<Record<number, Readonly<Record<number, number>>>>

/** The answers with one more choice made. A question already answered keeps its first answer. */
export function choose(answers: Answers, step: number, question: number, choice: number): Answers {
  if (answers[step]?.[question] !== undefined) return answers
  return { ...answers, [step]: { ...(answers[step] || {}), [question]: choice } }
}

/** Whether every question of a step has been answered: only then may the step name its picture. */
export function revealed(c: Case, step: number, answers: Answers): boolean {
  const mine = answers[step] || {}
  return c.steps[step].questions.every((_, i) => mine[i] !== undefined)
}

/**
 * How a choice shows once its question is answered: the correct one as
 * correct, the one chosen as wrong if it was not, the rest plain. Before the
 * question is answered, nothing is marked.
 */
export type Mark = 'correct' | 'wrong' | null
export function markOf(q: CaseQuestion, chosen: number | undefined, choice: number): Mark {
  if (chosen === undefined) return null
  if (choice === q.answer) return 'correct'
  return choice === chosen ? 'wrong' : null
}

/** Questions answered and answered correctly, over the whole case. */
export function score(c: Case, answers: Answers): { answered: number; correct: number; total: number } {
  let answered = 0, correct = 0, total = 0
  c.steps.forEach((s, i) => s.questions.forEach((q, j) => {
    total++
    const a = answers[i]?.[j]
    if (a === undefined) return
    answered++
    if (a === q.answer) correct++
  }))
  return { answered, correct, total }
}
