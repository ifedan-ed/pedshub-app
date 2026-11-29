/**
 * The shapes the heart drawer reads and writes. The input shapes are the
 * content workspace's data formats (cardiology/figures/README.md, "Lesion
 * file schema (format 1)" and "Geometry file"); they are typed loosely where
 * the schema is open (a feature's own parameters), and every parameter is
 * checked where it is used.
 */

export type Point = [number, number]
export type ArrowSpec = [number, number, number]          // x, y, angle (0 = right, 90 = down)
export type BloodKind = 'arterial' | 'venous' | 'mixed'

export interface LesionValue {
  sat?: number | string; p?: string; note?: string
  /** Lab-only: a model's result printed under the figure's own pressure (models.ts, beside_printed). */
  beside?: string
}
export interface LesionLabel { name?: string; at?: Point; anchor?: string; hide?: boolean }
export interface LesionNote {
  text: string; at: Point; anchor?: string; to?: Point; rot?: number; on_blood?: boolean; bold?: boolean
}
export interface LesionFeature { kind: string; id?: string; note?: string; [param: string]: unknown }

/** One circulation, after any `extends` has been merged (see load.ts). */
export interface Lesion {
  format: number
  name: string
  title: string
  alt: string
  sample?: boolean
  extends?: string
  drop?: string[]
  blood?: Record<string, BloodKind>
  values?: Record<string, LesionValue>
  labels?: Record<string, LesionLabel>
  features?: LesionFeature[]
  notes?: LesionNote[]
  sources?: string[]
  [key: string]: unknown
}

/** figures/kit/geometry.json. Every absolute position lives there. */
export type Geometry = Record<string, any>                // eslint-disable-line @typescript-eslint/no-explicit-any

/** Paint order, back to front (heartkit LAYERS). */
export const LAYERS = ['back', 'wall', 'chamber', 'front', 'over', 'mark', 'arrow', 'text', 'legend'] as const
export type Layer = typeof LAYERS[number]

/**
 * What a drawn element shows, for the lab's switches: flow arrows, the
 * names, the saturations and the pressures can each be turned off without
 * redrawing anything else.
 */
export type Role = 'arrow' | 'name' | 'sat' | 'pressure'

/** One SVG element, as data: what the Expo app can hand to react-native-svg. */
export interface Element {
  layer: Layer
  tag: string
  /** Attribute names as in SVG (stroke-width), values already formatted. */
  attrs: [string, string][]
  text?: string
  /** The part a tap on this element selects (a chamber, a vessel, a feature). */
  part?: string
  role?: Role
}

/** A tappable part of the drawing and what the data says about it. */
export interface Part {
  id: string
  type: 'chamber' | 'vessel' | 'feature'
  /** The short name printed on the figure (RA, Neo-Ao, PDA). */
  label: string
  /** The full name (Right atrium, Patent ductus arteriosus). */
  title: string
  /** The blood kinds the part carries, in drawing order (chambers and vessels). */
  blood: BloodKind[]
  sat?: string
  p?: string
  /** The lesion's own note on this feature, or on this chamber's or vessel's
   *  printed value (values.<label>.note), if it has one. Never made up. */
  note?: string
  /** For a feature: the chambers or vessels it acts on, highlighted with it. */
  targets: string[]
}

export interface Drawing {
  name: string
  title: string
  alt: string
  /** Where the lesion's numbers come from, as the lesion file states them. */
  sources: string[]
  width: number
  height: number
  elements: Element[]
  parts: Part[]
  /** Text that leaves the figure or sits on other text or a vessel. */
  checks: string[]
}

export interface Layers { arrows: boolean; names: boolean; sats: boolean; pressures: boolean }
export const ALL_LAYERS: Readonly<Layers> = Object.freeze({ arrows: true, names: true, sats: true, pressures: true })
