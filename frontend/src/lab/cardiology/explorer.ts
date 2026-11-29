/**
 * What the circulation explorer works out from the index and a drawing,
 * kept apart from the page so it can be tested without rendering anything.
 *
 * The explorer's list is lab/index.json (kit/index.json), the one source of
 * its grouping: groups by physiology, each heart with its article and the
 * operations and slider models that apply to it.
 */
import type { Lesion, Part } from '../heart'
import type { IndexEntry, IndexGroup } from './kit'

export interface Entry { group: IndexGroup; entry: IndexEntry }

/** Where a heart sits in the index, or null when the explorer does not list it. */
export function findEntry(groups: readonly IndexGroup[], name: string): Entry | null {
  for (const group of groups) {
    const entry = group.entries.find(e => e.lesion === name)
    if (entry) return { group, entry }
  }
  return null
}

/** A picker row: the heart, its depth under the stage it extends, and its label. */
export interface PickRow { name: string; label: string; depth: number }

/**
 * A group's hearts for the picker, in the index's order, with a surgical
 * stage indented under the stage it extends when both are in the group.
 * Several files share a short title ("After the arterial switch" in three
 * articles); a title that repeats within its group gets its article's title
 * after it, so the choices can be told apart.
 */
export function pickRows(group: IndexGroup, lesions: Readonly<Record<string, Lesion>>,
  articleTitles: Readonly<Record<string, string>>): PickRow[] {
  const inGroup = new Set(group.entries.map(e => e.lesion))
  const count = new Map<string, number>()
  for (const e of group.entries) count.set(e.title, (count.get(e.title) || 0) + 1)
  return group.entries.map(e => {
    let depth = 0
    const seen = new Set<string>()
    for (let p = lesions[e.lesion]?.extends; p && inGroup.has(p) && !seen.has(p); p = lesions[p]?.extends) {
      seen.add(p)
      depth++
    }
    const article = e.article !== undefined ? articleTitles[String(e.article)] : undefined
    const label = (count.get(e.title) || 0) > 1 && article ? `${e.title} · ${article}` : e.title
    return { name: e.lesion, label, depth }
  })
}

/** A heart in a stage row: its name and the title the index gives it. */
export interface Stage { name: string; title: string }

/**
 * The stages around a heart within its group: the stages it builds on (its
 * `extends` chain, oldest first), itself, then the stages built on it.
 * Within the group only: most hearts extend the normal one, which is not a
 * stage before them. Empty when the heart stands alone, so the page shows
 * no stage row.
 */
export function stagesOf(group: IndexGroup, lesions: Readonly<Record<string, Lesion>>, name: string): Stage[] {
  const listed = new Map(group.entries.map(e => [e.lesion, e.title]))
  if (!listed.has(name)) return []
  const before: Stage[] = []
  const seen = new Set([name])
  for (let p = lesions[name]?.extends; p && listed.has(p) && !seen.has(p); p = lesions[p]?.extends) {
    seen.add(p)
    before.unshift({ name: p, title: listed.get(p)! })
  }
  const after = [...listed].filter(([n]) => lesions[n]?.extends === name).map(([n, title]) => ({ name: n, title }))
  return before.length || after.length ? [...before, { name, title: listed.get(name)! }, ...after] : []
}

/**
 * A stylesheet that fades every part but the ones kept. The explorer keeps a
 * tapped part and what it acts on; an operation step keeps the features it
 * is about. Changing the selection swaps this one rule; the drawing itself
 * is not redrawn.
 */
export function highlightCss(scope: string, keep: readonly string[]): string {
  if (!keep.length) return ''
  const not = keep.map(id => `:not([data-part="${cssString(id)}"])`).join('')
  return `${scope} [data-part]${not}{opacity:.28}`
}

/** The ids a tapped part keeps in full colour: itself and its targets. */
export function selectionIds(part: Part | null): string[] {
  return part ? [part.id, ...part.targets] : []
}

function cssString(s: string): string {
  return s.replace(/["\\]/g, '\\$&')
}

/** A printed pressure as a reader says it: "m 3" is a mean. */
export function pressureText(p: string): string {
  const mean = /^m\s*(.+)$/.exec(p)
  return mean ? `mean ${mean[1]} mmHg` : `${p} mmHg`
}
