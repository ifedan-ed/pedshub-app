import type { Lesion } from './types'

/** The raw lesion files by name (the file stem), as the caller holds them. */
export type LesionSource = (name: string) => Lesion | undefined

const MERGED = ['blood', 'values', 'labels'] as const
const APPENDED = ['features', 'notes'] as const

/**
 * A lesion with its `extends` chain resolved, as heartkit.load does it: a
 * surgical stage names the stage before. `blood`, `values` and `labels` merge
 * over the parent's; `features` and `notes` are appended after the parent's,
 * once `drop` has removed parent features by id or by kind. `sample` is not
 * inherited. The result is a fresh object: the drawer may change it, and the
 * caller's copy of the data must stay as loaded.
 */
export function resolveLesion(name: string, source: LesionSource, seen: string[] = []): Lesion {
  if (seen.includes(name)) throw new Error(`lesion ${name} extends itself: ${[...seen, name].join(' -> ')}`)
  const raw = source(name)
  if (!raw) throw new Error(seen.length ? `lesion ${seen[seen.length - 1]} extends ${name}, which does not exist` : `no lesion called ${name}`)
  // A JSON copy rather than structuredClone, which React Native's engine lacks.
  const spec: Lesion = JSON.parse(JSON.stringify(raw))
  const parent = spec.extends
  delete spec.extends
  if (!parent) return spec
  const base = resolveLesion(parent, source, [...seen, name])
  const drop = new Set(spec.drop || [])
  delete spec.drop
  const out: Lesion = { ...base }
  for (const [k, v] of Object.entries(spec)) {
    if (!(MERGED as readonly string[]).includes(k) && !(APPENDED as readonly string[]).includes(k)) out[k] = v
  }
  for (const k of MERGED) out[k] = { ...(base[k] || {}), ...(spec[k] || {}) } as never
  out.features = (base.features || []).filter(ft => !drop.has(ft.id as string) && !drop.has(ft.kind)).concat(spec.features || [])
  out.notes = (base.notes || []).concat(spec.notes || [])
  if (!('sample' in spec)) delete out.sample
  return out
}

/** The chain of names a lesion builds on, itself last (normal -> ... -> name). */
export function lineage(name: string, source: LesionSource): string[] {
  const out: string[] = []
  for (let n: string | undefined = name; n; n = source(n)?.extends) {
    if (out.includes(n)) throw new Error(`lesion ${name} extends itself`)
    out.unshift(n)
  }
  return out
}
