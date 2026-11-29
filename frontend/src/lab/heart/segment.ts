import type { ArrowSpec, BloodKind, Layer, Point } from './types'

/**
 * The part a segment selects in the lab, by segment name. Parts are the
 * names numbers are printed against (values keys), so a tap shows the same
 * numbers the figure prints. Segments made by a feature belong to that
 * feature instead (set where they are made).
 */
export const SEGMENT_PART: Record<string, string> = {
  SVC_up: 'SVC', SVC_low: 'SVC', IVC: 'IVC', IVC_stub: 'IVC', PV0: 'PVs', PV1: 'PVs',
  MPA: 'PA', RPA: 'PA', LPA: 'PA', AAo: 'Ao', arch: 'Ao', DAo: 'DAo',
  IVC_low: 'IVC_low', UV: 'UV', DV: 'DV', UA: 'UA',
}

/**
 * One named stretch of vessel. Features change segments (colour, width,
 * state, path) before anything is drawn, which is what lets an operation be
 * described as data.
 */
export class Segment {
  pts: Point[]
  w: number
  arrows: ArrowSpec[]
  blood: BloodKind | null
  state: 'open' | 'divided' | 'hidden' = 'open'
  cap = 'butt'
  part: string | undefined
  constructor(readonly name: string, pts: Point[], w: number, readonly group: string, public layer: Layer = 'front',
    public halo: Point[][] | boolean | null = null, arrows: ArrowSpec[] = [], public r = 0, blood: BloodKind | null = null) {
    this.pts = pts.map(p => [p[0], p[1]] as Point)
    this.w = w
    this.arrows = arrows.map(a => [a[0], a[1], a[2]] as ArrowSpec)
    this.blood = blood
    this.part = SEGMENT_PART[name]
  }
}
