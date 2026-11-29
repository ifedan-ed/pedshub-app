/**
 * Operations step by step and the stage paths (lab/operations.json in the
 * content workspace, copied into kit/operations.json): which heart each step
 * draws, what the step is about, and how the printed numbers move from one
 * step to the next.
 *
 * No React and no DOM: the page asks this module what to show and the
 * drawer draws it. Every number shown is one a lesion file prints; nothing
 * is interpolated between steps.
 */
import type { Drawing, Lesion, Part } from '../heart'

export interface OperationStep {
  title: string
  text: string
  /** A lesion file, steps/<name> for an intermediate heart, or null when the kit cannot draw it. */
  lesion: string | null
  /** A static drawing (kit/figures) shown with or instead of the heart. */
  figure?: string
  /** Ids of the features in that lesion the step is about. */
  focus?: string[]
}
export interface Operation {
  id: string; title: string; kind: 'surgery' | 'catheter' | 'hybrid'
  article: number; articles?: number[]; summary: string; note?: string
  steps: OperationStep[]
  related: { lesions?: string[]; figures?: string[]; operations?: string[]; models?: string[] }
}
export interface StagePath {
  id: string; title: string; article: number
  lesions: string[]
  /** Alternatives at a stage, keyed by the stage's lesion (or a name such as "first stage"). */
  branches?: Record<string, string[]>
  operations: string[]
}
export interface OperationsFile { operations: Operation[]; paths: StagePath[] }

export const KIND_TITLES: Readonly<Record<Operation['kind'], string>> = {
  surgery: 'Surgery', catheter: 'Catheter', hybrid: 'Hybrid',
}

export function findOperation(file: OperationsFile, id: string): Operation | null {
  return file.operations.find(o => o.id === id) || null
}

export function findPath(file: OperationsFile, id: string): StagePath | null {
  return file.paths.find(p => p.id === id) || null
}

/**
 * The step to show for a "?step=" value: 1-based, as a reader counts. A
 * missing value is the first step; anything that is not one of the steps is
 * null, so the page can say so instead of quietly showing another step.
 */
export function stepIndex(op: Operation, raw: string | null): number | null {
  if (raw === null || raw === '') return 0
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return n >= 1 && n <= op.steps.length ? n - 1 : null
}

/**
 * The part ids a step's focus names on its drawing, and what each acts on,
 * for the same fade the explorer uses for a tapped feature. A focus id with
 * no part on the drawing is an error: the data says the step is about
 * something the heart does not show.
 */
export function focusParts(step: OperationStep, drawing: Drawing): Part[] {
  return (step.focus || []).map(id => {
    const part = drawing.parts.find(p => p.id === `f:${id}`)
    if (!part) throw new Error(`step "${step.title}" is about ${id}, which ${drawing.name} does not draw as a part`)
    return part
  })
}

/** The ids to keep in full colour for these parts: each part and its targets. */
export function keepIds(parts: readonly Part[]): string[] {
  return [...new Set(parts.flatMap(p => [p.id, ...p.targets]))]
}

/** A lesion's printed saturations and pressures, by label. */
export interface Printed { sat?: string; p?: string }
export function printed(lesion: Lesion | null): Record<string, Printed> {
  const out: Record<string, Printed> = {}
  for (const [label, v] of Object.entries(lesion?.values || {})) {
    const sat = typeof v.sat === 'number' ? `${v.sat}%` : v.sat || undefined
    if (sat || v.p) out[label] = { ...(sat ? { sat } : {}), ...(v.p ? { p: v.p } : {}) }
  }
  return out
}

export interface Change { label: string; field: 'sat' | 'p'; from: string; to: string }

/**
 * What the printed numbers did by this step: each saturation or pressure
 * this step's heart prints, against the last earlier step that printed the
 * same label. Intermediate hearts often print nothing (they show what is
 * cut or joined), so "the step before" is the last one with a number for
 * that label, not merely the previous step. Unchanged numbers are left out.
 */
export function changesAt(lesions: readonly (Lesion | null)[], index: number): Change[] {
  const now = printed(lesions[index])
  const out: Change[] = []
  for (const [label, v] of Object.entries(now)) {
    for (const field of ['sat', 'p'] as const) {
      const to = v[field]
      if (!to) continue
      for (let i = index - 1; i >= 0; i--) {
        const from = printed(lesions[i])[label]?.[field]
        if (!from) continue
        if (from !== to) out.push({ label, field, from, to })
        break
      }
    }
  }
  return out
}

export interface BeforeAfter { label: string; before: string; after: string }

/**
 * The saturations before and after the whole operation: the first step's
 * heart against the last step's, for every label both print. Empty when
 * either end prints none (the ALCAPA steps draw no heart at all).
 */
export function saturationsBeforeAfter(lesions: readonly (Lesion | null)[]): BeforeAfter[] {
  const first = lesions.findIndex(l => l && Object.keys(printed(l)).length)
  let last = -1
  for (let i = lesions.length - 1; i >= 0; i--) if (lesions[i] && Object.keys(printed(lesions[i])).length) { last = i; break }
  if (first < 0 || last <= first) return []
  const a = printed(lesions[first]), b = printed(lesions[last])
  return Object.keys(b).filter(k => a[k]?.sat && b[k].sat).map(k => ({ label: k, before: a[k].sat!, after: b[k].sat! }))
}

export interface PathStage {
  /** The lesion drawn at this stage. */
  lesion: string
  /** The alternatives at this stage, this stage's lesion among them, or empty. */
  choices: string[]
}

/**
 * A stage path as stages: each of its lesions, with the alternatives the
 * data offers at that stage. The data keys a branch by the stage it leaves
 * from ("253-newborn": the three first-stage operations that follow it) or,
 * where nothing comes before, by a name of its own ("first stage"); either
 * way the list holds the alternatives for the stage that is among them.
 */
export function pathStages(path: StagePath): PathStage[] {
  const branches = Object.entries(path.branches || {})
  return path.lesions.map((lesion, i) => {
    const at = branches.find(([key, list]) => list.includes(lesion)
      && (key === path.lesions[i - 1] || !path.lesions.includes(key)))
    return { lesion, choices: at ? at[1] : [] }
  })
}

/** The path's operations whose steps draw this lesion, in the path's order. */
export function operationsAt(file: OperationsFile, path: StagePath, lesion: string): Operation[] {
  return path.operations
    .map(id => findOperation(file, id))
    .filter((o): o is Operation => !!o && o.steps.some(s => s.lesion === lesion))
}

/** The stage paths that pass through an operation. */
export function pathsThrough(file: OperationsFile, opId: string): StagePath[] {
  return file.paths.filter(p => p.operations.includes(opId))
}
