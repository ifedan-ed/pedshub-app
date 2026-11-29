/**
 * The heart drawer: one schematic heart, drawn from the cardiology kit's
 * lesion data (figures/kit in the content workspace, copied into
 * src/lab/cardiology/kit). A TypeScript port of heartkit.py that prints the
 * same SVG for the same lesion, so an article's figure and the lab show one
 * heart.
 *
 * Self-contained on purpose: no DOM, no React, no fetch. The website's lab
 * and, later, the Expo app call the same functions:
 *
 *   const lesion = resolveLesion('253-glenn', name => lesions[name])
 *   const drawing = buildHeart(lesion, geometry)         // data: elements, parts, checks
 *   const svg = heartSvg(drawing, { theme: DARK, layers, parts: true })
 *
 * docs/lab.md describes the API and the data.
 */
export { buildHeart } from './heart'
export { resolveLesion, lineage } from './load'
export type { LesionSource } from './load'
export { heartSvg, shown } from './svg'
export type { SvgOptions } from './svg'
export { LIGHT, DARK, FONT_FAMILY } from './theme'
export type { Theme } from './theme'
export { featureTitle, CHAMBER_TITLES, VESSEL_TITLES } from './parts'
export { ALL_LAYERS, LAYERS } from './types'
export type { Drawing, Element, Geometry, Layers, Lesion, LesionFeature, Part, Role, BloodKind } from './types'
