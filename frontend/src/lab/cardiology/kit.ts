/**
 * The cardiology lab's data, as the lab reads it: the geometry, every lesion
 * the lab can draw (and the ones they extend), the operations' intermediate
 * hearts and static figures, and the three lab files: the explorer's index,
 * the operations and the slider models. Copied from the content workspace by
 * scripts/sync-heart-kit.py, which checks every reference; nothing here reads
 * another workspace.
 *
 * Imported only with import(): the whole lab's data is one chunk of its own,
 * fetched when a lab page first opens and never part of the main bundle.
 */
import type { Geometry, Lesion } from '../heart'
import type { ModelsFile } from './models'
import type { OperationsFile } from './operations'
import geometryJson from './kit/geometry.json'
import indexJson from './kit/index.json'
import operationsJson from './kit/operations.json'
import modelsJson from './kit/models.json'
import articlesJson from './kit/articles.json'

/** One heart in the explorer's list (lab/index.json). */
export interface IndexEntry {
  lesion: string; title: string; description: string; article?: number
  operations: string[]; models: string[]
}
export interface IndexGroup { id: string; title: string; description: string; entries: IndexEntry[] }
export interface StaticFigure { title: string; alt: string; caption?: string; svg: string }

const lesionFiles = import.meta.glob<Lesion>('./kit/lesions/*.json', { eager: true, import: 'default' })
const stepFiles = import.meta.glob<Lesion>('./kit/steps/*.json', { eager: true, import: 'default' })
const figureFiles = import.meta.glob<StaticFigure>('./kit/figures/*.json', { eager: true, import: 'default' })

const stem = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length)
function byStem<T>(files: Record<string, T>, prefix = ''): Readonly<Record<string, T>> {
  return Object.freeze(Object.fromEntries(Object.entries(files).map(([p, v]) => [prefix + stem(p), v])))
}

/**
 * Lesions by the name the lab files use: the file stem for a lesion, and
 * steps/<stem> for an operation's intermediate heart (lab/operations.json).
 */
export const lesions: Readonly<Record<string, Lesion>> = Object.freeze({
  ...byStem(lesionFiles as Record<string, Lesion>),
  ...byStem(stepFiles as Record<string, Lesion>, 'steps/'),
})
export const figures: Readonly<Record<string, StaticFigure>> = byStem(figureFiles as Record<string, StaticFigure>)

export const geometry: Geometry = geometryJson
export const groups: readonly IndexGroup[] = (indexJson as { groups: IndexGroup[] }).groups
export const operations: OperationsFile = operationsJson as unknown as OperationsFile
export const models: ModelsFile = modelsJson as unknown as ModelsFile
/** Article titles by id, for the links back to the reading. */
export const articleTitles: Readonly<Record<string, string>> = (articlesJson as { titles: Record<string, string> }).titles

/** The raw lesion by name, for resolveLesion. */
export const lesionSource = (name: string): Lesion | undefined => lesions[name]
