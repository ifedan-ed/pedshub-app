/**
 * The lab's slider models (lab/models.json in the content workspace, copied
 * into kit/models.json): evaluating one, and applying its results to a heart.
 *
 * Kept free of React and the DOM, like the drawer, so the same code serves
 * the website and, later, the app. A page holds the inputs; this module
 * turns them into numbers (evaluate) and the numbers into a changed lesion
 * that the drawer draws (applyBinding). Each model is compiled once, and
 * evaluating it is a handful of arithmetic operations, so the page can run
 * it on every slider movement.
 *
 * These are teaching models (models.json "about"): the page must say so
 * wherever their numbers are shown.
 */
import type { BloodKind, Lesion } from '../heart'
import { compileCondition, compileExpr } from './expr'
import type { ConditionFn, Env, NumberFn } from './expr'

export interface ModelInput {
  name: string; label: string; unit: string; min: number; max: number; default: number
  step?: number; presets?: Record<string, number>; advanced?: boolean; text?: string
}
export interface ModelEquation { name: string; expr: string; text?: string; unit?: string }
export interface ModelAction { label: string; multiply: Record<string, number> }
export type BindingRow =
  | { values: string; field: 'sat' | 'p'; from: string; format: string; adds_label?: boolean; beside_printed?: boolean }
  | { blood: string; when: string; then: BloodKind; else: BloodKind }
  | { feature: string; param: string; when: string; then: string; else: string }
  | { feature_kind: string; param: string; when: string; then: string; else: string }
  | { readout: string; from: string; format: string }
  | { switch_lesion: string; when: string }
/**
 * One heart a model drives. `start` holds the inputs it opens with, so the
 * first frame equals the printed figure; `title` replaces the figure's title
 * while the model is in use; `text` is a remark for the file's reader.
 */
export interface ModelBinding {
  lesion: string; set: BindingRow[]; start?: Record<string, number>; title?: string; text?: string
}
export interface ModelCheck { text: string; in: Record<string, number>; out: Record<string, number>; valid?: boolean }
export interface CurveLine { y: string; label: string; unit: string }
export interface CurveBand { y: string; from: number; to: number; label: string }
export interface ModelCurve {
  x: string; x_label: string; from: number; to: number; lines: CurveLine[]; bands?: CurveBand[]; text?: string
}
export interface Model {
  id: string; title: string; teaches: string; circuit: string
  inputs: ModelInput[]; equations: ModelEquation[]; outputs: string[]
  actions?: ModelAction[]; actions_text?: string
  valid_when?: string; valid_text?: string; curve?: ModelCurve
  bindings: ModelBinding[]; assumptions: string[]; sources: string[]; unsourced?: string[]; checks: ModelCheck[]
}
export interface ModelsFile { about: string; units: string; models: Model[]; sources: Record<string, string> }

export type Inputs = Record<string, number>
export type Values = Readonly<Record<string, number>>

/** A model with its expressions parsed once. */
export interface CompiledModel {
  model: Model
  equations: { name: string; fn: NumberFn }[]
  valid: ConditionFn | null
}

const compiled = new WeakMap<Model, CompiledModel>()

/** Parse a model's expressions; the result is cached per model object. */
export function compileModel(model: Model): CompiledModel {
  const hit = compiled.get(model)
  if (hit) return hit
  const known = new Set(model.inputs.map(i => i.name))
  const equations = model.equations.map(eq => {
    const c = compileExpr(eq.expr)
    // build.py checks this order too; a port that read a name before it is
    // defined would quietly use the previous slider position's value.
    for (const n of c.names) if (!known.has(n)) throw new Error(`${model.id}: ${eq.name} reads ${n} before it is defined`)
    if (known.has(eq.name)) throw new Error(`${model.id}: ${eq.name} is defined twice`)
    known.add(eq.name)
    return { name: eq.name, fn: c.fn }
  })
  const out: CompiledModel = { model, equations, valid: model.valid_when ? compileCondition(model.valid_when).fn : null }
  compiled.set(model, out)
  return out
}

/** Each input at its default. */
export function defaults(model: Model): Inputs {
  return Object.fromEntries(model.inputs.map(i => [i.name, i.default]))
}

/** The inputs a heart opens with: the defaults, then its binding's "start". */
export function startInputs(model: Model, binding: ModelBinding | null): Inputs {
  return { ...defaults(model), ...(binding?.start || {}) }
}

/**
 * Every input and every equation's result. Inputs not given take their
 * default; a name the model does not have is an error, never ignored.
 */
export function evaluate(model: Model, given: Partial<Inputs> = {}): Values {
  const m = compileModel(model)
  const env: Record<string, number> = defaults(model)
  for (const [k, v] of Object.entries(given)) {
    if (!(k in env)) throw new Error(`${model.id} has no input ${k}`)
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${model.id}: ${k} must be a number`)
    env[k] = v
  }
  for (const eq of m.equations) env[eq.name] = eq.fn(env)
  return env
}

/** Whether the result is inside the range the model holds for (valid_when). */
export function isValid(model: Model, values: Values): boolean {
  const m = compileModel(model)
  return m.valid ? m.valid(values as Env) : true
}

/**
 * A Python format string as models.json writes them ("{0:.0f}",
 * "m {0:.0f}", "{0:.0%} of normal"), applied to one number. Only the fixed
 * and percent specs are read; anything else is an error, since a guess
 * would print a wrong number. Exact ties round to even, as Python does
 * ("{0:.0f}".format(2.5) is "2"), where toFixed would round up.
 */
export function pyFormat(fmt: string, x: number): string {
  const m = /^([^{}]*)\{0:\.(\d)([f%])\}([^{}]*)$/.exec(fmt)
  if (!m) throw new Error(`format ${JSON.stringify(fmt)} is not one the lab reads`)
  const [, before, places, kind, after] = m
  const v = kind === '%' ? x * 100 : x
  return `${before}${fixedEven(v, Number(places))}${kind === '%' ? '%' : ''}${after}`
}

function fixedEven(x: number, places: number): string {
  const scale = 10 ** places
  const scaled = x * scale
  // Only a value exactly halfway (representable as such) is a tie.
  if (Number.isInteger(scaled * 2) && !Number.isInteger(scaled)) {
    const lo = Math.floor(scaled)
    const n = lo % 2 === 0 ? lo : lo + 1
    return (n / scale).toFixed(places)
  }
  const s = x.toFixed(places)
  // Python writes -0.0 as "-0"; neither belongs on a heart.
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s
}

/** The binding that drives a lesion, or null when the model has none for it. */
export function bindingFor(model: Model, lesion: string): ModelBinding | null {
  return model.bindings.find(b => b.lesion === lesion) || null
}

/** Every lesion a model can drive, in the order its bindings list them. */
export function boundLesions(model: Model): string[] {
  return model.bindings.map(b => b.lesion)
}

export interface Readout { label: string; text: string }
export interface Bound {
  /** The lesion to draw: the bound one, or the one switch_lesion moved to. */
  name: string
  lesion: Lesion
  readouts: Readout[]
  /** Whether the numbers may be shown (valid_when); when not, none are printed. */
  valid: boolean
}

const conditions = new Map<string, ConditionFn>()
function when(src: string, values: Values): boolean {
  let fn = conditions.get(src)
  if (!fn) { fn = compileCondition(src).fn; conditions.set(src, fn) }
  return fn(values as Env)
}

/**
 * The heart a binding draws for these results (models.json "bindings").
 *
 * - values + field: replaces a printed number. A saturation that formats as
 *   a plain number is stored as a number, so the drawer prints it with its
 *   "%" as it does a lesion file's own; the value's note is removed, since it
 *   describes the printed figure's number, not the model's. With
 *   beside_printed the result is printed under the printed pressure
 *   ("100 syst", then "m 57"), and both stay. adds_label marks a label the figure does not
 *   print and the model adds on purpose (the sync script names any other
 *   unprinted one).
 * - blood: recolours a part.
 * - feature / feature_kind + param: sets a feature's parameter (every
 *   feature of that kind). A binding that names a feature the lesion lacks
 *   is an error, not skipped.
 * - readout: a number to show beside the heart.
 * - switch_lesion: draws another lesion instead while its condition holds.
 * - title: the figure's title while the model is in use.
 *
 * When the result is outside valid_when, nothing the model computed is
 * printed: the bound values are removed (a printed value a result stood
 * beside stays as printed) and no readouts are given, so a stale or
 * impossible number never stands on the heart.
 *
 * `resolve` returns a resolved lesion by name (resolveLesion over the kit);
 * the lesion it returns is not changed.
 */
export function applyBinding(model: Model, binding: ModelBinding, values: Values,
  resolve: (name: string) => Lesion): Bound {
  const valid = isValid(model, values)
  let drawn = binding.lesion
  for (const row of binding.set) {
    if ('switch_lesion' in row && when(row.when, values)) drawn = row.switch_lesion
  }
  const lesion: Lesion = JSON.parse(JSON.stringify(resolve(drawn)))
  if (binding.title) lesion.title = binding.title
  const readouts: Readout[] = []
  for (const row of binding.set) {
    if ('values' in row) {
      const v = { ...(lesion.values?.[row.values] || {}) }
      if (row.beside_printed) {
        const printed = v[row.field]
        if (printed === undefined || printed === '') throw new Error(`${model.id}: ${drawn} prints no ${row.values} ${row.field} to stand beside`)
        if (row.field !== 'p') throw new Error(`${model.id}: only a pressure can stand beside a printed one`)
        if (valid) v.beside = pyFormat(row.format, values[row.from])
      } else {
        delete v.note
        if (valid) {
          const text = pyFormat(row.format, values[row.from])
          if (row.field === 'sat') v.sat = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text
          else v.p = text
        } else {
          delete v[row.field]
        }
      }
      lesion.values = { ...(lesion.values || {}), [row.values]: v }
    } else if ('blood' in row) {
      lesion.blood = { ...(lesion.blood || {}), [row.blood]: when(row.when, values) ? row.then : row.else }
    } else if ('feature' in row || 'feature_kind' in row) {
      const match = 'feature' in row ? (f: { id?: string }) => f.id === row.feature : (f: { kind: string }) => f.kind === row.feature_kind
      const hits = (lesion.features || []).filter(match)
      if (!hits.length) throw new Error(`${model.id}: ${drawn} has no feature ${'feature' in row ? row.feature : row.feature_kind}`)
      const value = when(row.when, values) ? row.then : row.else
      for (const f of hits) f[row.param] = value
    } else if ('readout' in row) {
      if (valid) readouts.push({ label: row.readout, text: pyFormat(row.format, values[row.from]) })
    }
  }
  return { name: drawn, lesion, readouts, valid }
}

/**
 * Presets that share a name across inputs belong together (tet-spell's
 * "moderate" sets both the obstruction and the extraction), so they are
 * offered as one choice that sets every input it names. Advanced inputs'
 * presets are left out with the inputs themselves.
 */
export interface Preset { label: string; set: Inputs }
export function presets(model: Model): Preset[] {
  const out = new Map<string, Inputs>()
  for (const input of model.inputs) {
    if (input.advanced) continue
    for (const [label, value] of Object.entries(input.presets || {})) {
      out.set(label, { ...(out.get(label) || {}), [input.name]: value })
    }
  }
  return [...out].map(([label, set]) => ({ label, set }))
}

/** The inputs a learner moves: every input not marked advanced. */
export function controls(model: Model): ModelInput[] {
  return model.inputs.filter(i => !i.advanced)
}

/**
 * How an input is moved. A 0-or-1 input is a switch, anything else a
 * slider in its own steps, except an input with presets whose range holds
 * more than a thousand steps (the defect's resistance: 0 to a million, in
 * steps of 1, meaningful only at its four presets), which no finger can
 * set on a slider; it is set by its presets.
 */
export const MAX_SLIDER_STEPS = 1000
export function controlKind(input: ModelInput): 'switch' | 'slider' | 'presets' {
  if (!input.step) throw new Error(`input ${input.name} has no step`)
  if (input.min === 0 && input.max === 1 && input.step === 1) return 'switch'
  const steps = (input.max - input.min) / input.step
  if (steps > MAX_SLIDER_STEPS && input.presets && Object.keys(input.presets).length) return 'presets'
  return 'slider'
}

/**
 * The inputs after an action (tet-spell's spell and its treatments, which
 * multiply an input). An action whose result would leave an input's range
 * returns null: the page disables it rather than clamping to a number the
 * action did not give.
 */
export function applyAction(model: Model, inputs: Inputs, action: ModelAction): Inputs | null {
  const next = { ...inputs }
  for (const [name, factor] of Object.entries(action.multiply)) {
    const input = model.inputs.find(i => i.name === name)
    if (!input) throw new Error(`${model.id}: action ${action.label} multiplies ${name}, which is not an input`)
    const v = next[name] * factor
    if (v < input.min || v > input.max) return null
    next[name] = v
  }
  return next
}

/**
 * Points of the model's curve (mixing: saturation, body share and oxygen
 * delivery against Qp:Qs), with the other inputs held where they are.
 */
export function curvePoints(model: Model, inputs: Inputs, n = 93): { x: number; y: Record<string, number> }[] {
  const c = model.curve
  if (!c) return []
  const out: { x: number; y: Record<string, number> }[] = []
  for (let i = 0; i < n; i++) {
    const x = c.from + (c.to - c.from) * i / (n - 1)
    const v = evaluate(model, { ...inputs, [c.x]: x })
    out.push({ x, y: Object.fromEntries(c.lines.map(l => [l.y, v[l.y]])) })
  }
  return out
}

/**
 * A curve's lines grouped into panels: lines in percent together, every
 * other unit together, so a saturation and a ratio never share an axis.
 * Each panel carries the bands drawn on its lines (the mixing curve's 75 to
 * 85% target).
 */
export interface CurvePanel { lines: CurveLine[]; bands: CurveBand[] }
export function curvePanels(model: Model): CurvePanel[] {
  const c = model.curve
  if (!c) return []
  const groups = [c.lines.filter(l => l.unit === '%'), c.lines.filter(l => l.unit !== '%')].filter(g => g.length)
  return groups.map(lines => ({ lines, bands: (c.bands || []).filter(b => lines.some(l => l.y === b.y)) }))
}

/**
 * The inputs that can change what this binding shows: every input the
 * binding's rows (and the model's curve and validity check) read, directly
 * or through the equations. The mixing model drives a Norwood heart and a
 * Glenn heart with different results, and a slider that moves nothing on
 * the heart in view is left off the page.
 */
export function usedInputs(model: Model, binding: ModelBinding): Set<string> {
  const reads = new Map(model.equations.map(e => [e.name, compileExpr(e.expr).names]))
  const want: string[] = []
  for (const row of binding.set) {
    if ('from' in row) want.push(row.from)
    if ('when' in row) want.push(...compileCondition(row.when).names)
  }
  if (model.curve) want.push(model.curve.x, ...model.curve.lines.map(l => l.y))
  if (model.valid_when) want.push(...compileCondition(model.valid_when).names)
  const seen = new Set<string>()
  while (want.length) {
    const n = want.pop()!
    if (seen.has(n)) continue
    seen.add(n)
    want.push(...(reads.get(n) || []))
  }
  return new Set(model.inputs.map(i => i.name).filter(n => seen.has(n)))
}

/**
 * A number as an input shows it: at least the step's decimals, and up to
 * two more where an action has moved it off the step (13.5 after SVR x
 * 0.75 must not read as 14). Here rather than in a component so the website
 * and the app print an input the same way.
 */
export function inputText(input: ModelInput, v: number): string {
  const places = input.step ? Math.max(0, -Math.floor(Math.log10(input.step) + 1e-9)) : 0
  return Number(v.toFixed(Math.max(places, 2))).toString()
}

/** Whether two input values are the same setting (a preset is on), past float noise. */
export function sameValue(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9
}
