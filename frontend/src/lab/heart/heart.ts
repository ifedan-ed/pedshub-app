import { Canvas } from './canvas'
import { f, g as fmtG, textWidth } from './format'
import { FEATURES, applyFeature } from './features'
import { CHAMBER_TITLES, VESSEL_TITLES, featureTitle } from './parts'
import { LAYERS } from './types'
import { Segment } from './segment'
import { BLOOD, LEGEND_BLOOD, MARK, ON_BLOOD, SURG, SURG_FILL, WALL, WALL_EDGE } from './tokens'
import type { ArrowSpec, BloodKind, Drawing, Element, Geometry, Lesion, LesionLabel, LesionValue, Part, Point } from './types'

/*
 * The heart schematic, ported from heartkit.py (the content workspace's
 * cardiology/tools/heartkit.py). One fixed teaching layout, seen from the
 * front, is drawn from data: which blood each chamber and vessel carries, the
 * numbers to print, and a list of features (defects, obstructions,
 * operations). Every position comes from the geometry file; only mark styling
 * (stroke widths, arrowheads, small offsets from a part) lives here, as in
 * heartkit, so that the two drawers place everything identically.
 *
 * Order matters throughout: elements are emitted in the same sequence as
 * heartkit's, segments are drawn in insertion order, and a re-inserted key
 * keeps its place (JavaScript's Map and object key order match Python's dict).
 */

/** Feature kinds that annotate rather than change the heart. */
const NOT_PARTS = new Set(['note', 'arrow', 'flow'])

const DEFAULT_BLOOD: Record<string, BloodKind> = {
  SVC: 'venous', IVC: 'venous', RA: 'venous', RV: 'venous', PA: 'venous',
  PVs: 'arterial', LA: 'arterial', LV: 'arterial', Ao: 'arterial',
}

export interface ChamberBox { x: number; y: number; w: number; h: number; lx: number; ly: number | null }
export type Site = [number, number, string, number]          // x, y, "v" | "h", width
export type Slot = [number, number, string]                  // x, y, anchor
type Box = { box: number[]; text?: string[]; label?: number[] }

/** The heart being built: base anatomy plus whatever the features change. */
export class Heart {
  readonly G: Geometry
  readonly FG: Geometry
  readonly W: number
  readonly X_CAVA: number
  readonly W_CAVA: number
  readonly X_L: number
  readonly X_R: number
  readonly X_C: number
  readonly W_TRUNK: number
  readonly Y_ROOT: number
  readonly Y_PA: number
  readonly W_BR: number
  readonly Y_ARCH: number
  readonly X_DAO: number
  readonly W_DAO: number
  readonly X_DA: number
  readonly Y_VALVE: number
  readonly X_SEPT: number
  readonly c: Canvas
  readonly blood: Record<string, BloodKind>
  readonly values: Record<string, LesionValue>
  readonly labelOpts: Record<string, LesionLabel>
  seg = new Map<string, Segment>()
  readonly ch: Record<string, ChamberBox> = {}
  readonly av: Record<string, string> = {}
  semilunar = new Map<number, string>()
  readonly site: Record<string, Site> = {}
  readonly slot: Record<string, Slot> = {}
  readonly used = new Set<string>()
  boxes: Record<string, Box>
  aoX: number | null = null
  paX: number | null = null
  /** Lab-only: a full name for a part that a feature has renamed (the neo-aorta). */
  readonly partTitle: Record<string, string> = {}

  constructor(readonly spec: Lesion, geometry: Geometry) {
    const G = geometry
    this.G = G
    this.FG = G.features
    this.W = Number(G.width)
    // Systemic veins share one x so Glenn and Fontan read as one straight path.
    this.X_CAVA = Number(G.cava.x)
    this.W_CAVA = Number(G.cava.w)
    // Two outflow columns: L stands over the RV, R over the LV, uncrossed;
    // transposition is the same two columns with the vessels exchanged.
    this.X_L = Number(G.columns.L)
    this.X_R = Number(G.columns.R)
    this.X_C = Number(G.columns.C)
    this.W_TRUNK = Number(G.columns.w)
    this.Y_ROOT = Number(G.columns.root_y)
    this.Y_PA = Number(G.branch_pa.y)
    this.W_BR = Number(G.branch_pa.w)
    this.Y_ARCH = Number(G.arch.y)
    this.X_DAO = Number(G.dao.x)
    this.W_DAO = Number(G.dao.w)
    this.X_DA = Number(G.ductus.x)
    this.Y_VALVE = Number(G.valve_y)
    this.X_SEPT = Number(G.septum_x)
    this.c = new Canvas(this.W)
    this.blood = { ...DEFAULT_BLOOD, ...(spec.blood || {}) }
    this.values = Object.fromEntries(Object.entries(spec.values || {}).map(([k, v]) => [k, { ...v }]))
    if (!spec.labels) spec.labels = {}
    this.labelOpts = spec.labels
    for (const [k, v] of Object.entries(G.chambers as Record<string, { box: number[]; label_x: number }>)) {
      const [x, y, w, h] = v.box.map(Number)
      this.ch[k] = { x, y, w, h, lx: v.label_x, ly: null }
    }
    for (const k of Object.keys(G.av_valves)) this.av[k] = 'open'
    this.boxes = JSON.parse(JSON.stringify(G.boxes))
    this.base()
    this.arteries(this.X_R, this.X_L)
  }

  // ---- colour ------------------------------------------------------------

  /**
   * Blood kind of a segment or chamber: its own entry in the lesion, else
   * its group's, else what a feature set, else the normal default.
   */
  kind(name: string): BloodKind {
    const s = this.seg.get(name)
    const group = s ? s.group : name
    const own = this.spec.blood || {}
    for (const key of [name, group]) if (key in own) return own[key]
    if (s && s.blood) return s.blood
    return this.blood[name] || this.blood[group] || 'mixed'
  }

  colour(name: string): string {
    const k = this.kind(name)
    if (!(k in BLOOD)) throw new Error(`blood for ${name} is ${JSON.stringify(k)}; use arterial, venous or mixed`)
    return BLOOD[k]
  }

  // ---- anatomy -----------------------------------------------------------

  get body(): number[] { return this.boxes.lower_body.box }

  get bottom(): number {
    return Math.max(...Object.values(this.boxes).map(b => b.box[1] + b.box[3]))
  }

  /** Everything that does not depend on the great arteries. */
  base(): void {
    const { G, X_CAVA: x, W_CAVA, Y_PA } = this
    const cv = G.cava
    const up = this.boxes.upper_body.box
    const bx = this.body[0]
    const by = this.body[1] + this.body[3] / 2
    // The SVC is two segments so that a Glenn can keep the upper one and divide the lower.
    this.seg.set('SVC_up', new Segment('SVC_up', [[x, up[1] + up[3]], [x, Y_PA]], W_CAVA, 'SVC', 'front', true, [[x, cv.svc_arrows[0], 90]]))
    this.seg.set('SVC_low', new Segment('SVC_low', [[x, Y_PA], [x, cv.ra_top]], W_CAVA, 'SVC', 'front', true, [[x, cv.svc_arrows[1], 90]]))
    this.seg.set('IVC', new Segment('IVC', [[bx, by], [x, by], [x, cv.ra_bottom]], W_CAVA, 'IVC', 'front', null, [[x, cv.ivc_arrow, 270]], 14))
    const PV = G.pulmonary_veins
    PV.x.forEach((px: number, i: number) => {
      this.seg.set(`PV${i}`, new Segment(`PV${i}`, [[px, PV.y[0]], [px, PV.y[1]]], PV.w, 'PVs', 'front', null, [[px, PV.arrow_y, 90]]))
    })
    for (const [k, v] of Object.entries(G.slots as Record<string, Slot>)) this.slot[k] = [v[0], v[1], v[2]]
  }

  /**
   * (Re)build the great arteries. ao and pa are the x of the column each
   * trunk stands on (null for no trunk); trunk = true is a single common
   * trunk giving off the branch pulmonary arteries.
   */
  arteries(ao: number | null, pa: number | null, trunk = false): void {
    const { G, W_TRUNK, Y_PA, W_BR, Y_ROOT, Y_ARCH, X_DAO, X_L } = this
    const COL = G.columns
    const bp = G.branch_pa
    for (const k of ['MPA', 'RPA', 'LPA', 'AAo', 'arch', 'DAo']) this.seg.delete(k)
    for (const k of ['PA', 'Ao']) delete this.slot[k]
    this.aoX = ao
    this.paX = pa
    const wt = trunk ? Number(COL.trunk_w) : W_TRUNK
    const bx = this.body[0] + this.body[2]
    const by = this.body[1] + this.body[3] / 2
    const split = pa !== null ? pa : (trunk ? ao as number : X_L)
    const top = COL.top_y
    const ay = COL.arrow_y
    // Branch arteries run behind everything. Flow arrows sit in the gaps
    // between the vessels that cross in front of them.
    const cols = [ao, pa].filter((x): x is number => x !== null)
    const gaps = (bp.arrow_x as number[]).filter(gx => cols.every(x => Math.abs(gx - x) > W_TRUNK / 2 + 9))
    this.seg.set('RPA', new Segment('RPA', [[split, Y_PA], [bp.right_end, Y_PA]], W_BR, 'PA', 'back', null,
      gaps.filter(gx => gx < split - 20).map(gx => [gx, Y_PA, 180] as ArrowSpec)))
    this.seg.set('LPA', new Segment('LPA', [[split, Y_PA], [bp.left_end, Y_PA]], W_BR, 'PA', 'back', null,
      gaps.filter(gx => gx > split + 20).map(gx => [gx, Y_PA, 0] as ArrowSpec)))
    const stem = (pa || ao) as number
    const below: Point[] = [[stem, Y_ROOT], [stem, Y_PA + W_BR / 2 + 1]]
    if (pa !== null) {
      // The halo stops under the branch arteries: the trunk joins them.
      this.seg.set('MPA', new Segment('MPA', [[pa, Y_ROOT], [pa, Y_PA]], W_TRUNK, 'PA', 'front', [below], [[pa, ay, 270]]))
    }
    if (ao !== null) {
      const halo: Point[][] | boolean = trunk ? [below, [[ao, Y_PA - W_BR / 2 - 1], [ao, top]]] : true
      this.seg.set('AAo', new Segment('AAo', [[ao, Y_ROOT], [ao, top]], wt, 'Ao', 'front', halo, [[ao, ay, 270]]))
      this.seg.set('arch', new Segment('arch', [[ao, top + 1], [ao, Y_ARCH], [X_DAO, Y_ARCH], [X_DAO, G.dao.top_y + 1]], wt, 'Ao', 'front',
        true, [G.arch.arrow as ArrowSpec], G.arch.radius))
      this.seg.set('DAo', new Segment('DAo', [[X_DAO, G.dao.top_y], [X_DAO, by], [bx, by]], this.W_DAO, 'Ao', 'front', null,
        G.dao.arrows as ArrowSpec[], 14))
    }
    this.semilunar = new Map(cols.map(x => [x, 'open']))
    const sub = G.sites.subvalvar_y
    for (const [k, v] of Object.entries(G.sites as Record<string, unknown>)) {
      if (k !== 'subvalvar_y') { const s = v as Site; this.site[k] = [s[0], s[1], s[2], s[3]] }
    }
    const avx = G.av_valves
    this.site.tricuspid = [avx.tricuspid, this.Y_VALVE, 'v', 30]
    this.site.mitral = [avx.mitral, this.Y_VALVE, 'v', 30]
    if (pa !== null) {
      this.site.pulmonary = [pa, this.Y_VALVE, 'v', W_TRUNK]
      this.site.subpulmonary = [pa, sub, 'v', W_TRUNK]
    }
    if (ao !== null) {
      this.site.aortic = [ao, this.Y_VALVE, 'v', wt]
      this.site.subaortic = [ao, sub, 'v', wt]
    }
    // A trunk's label goes on its outer side, clear of the other trunk.
    const gap = COL.label_gap
    for (const [name, x] of [['PA', pa], ['Ao', ao]] as [string, number | null][]) {
      if (x !== null) {
        this.slot[name] = x < 180 ? [x - gap, COL.label_y, 'end'] : [x + gap + (trunk ? 2 : 0), COL.label_y, 'start']
      }
    }
  }

  // ---- drawing -----------------------------------------------------------

  drawSegment(s: Segment): void {
    const c = this.c
    if (s.state === 'hidden') return
    c.part = s.part
    if (s.state === 'divided') {
      this.used.add('closed')
      c.dashedTube(s.layer, s.pts, s.w, s.name)
    } else {
      c.tube(s.layer, s.pts, s.w, this.colour(s.name), s.r, s.cap, s.halo, s.name)
      // A thin vessel only has room for an arrowhead.
      for (const [x, y, ang] of s.arrows) c.arrow(x, y, ang, s.w < 12 ? 7.0 : 14.0, ON_BLOOD, false, 'arrow', s.w >= 12 ? 3.6 : 3.0)
    }
    c.part = undefined
  }

  drawBase(): void {
    const { c, G, Y_ARCH, Y_VALVE } = this
    // Organ boxes close the loop, so a reader can follow blood all the way round.
    for (const box of Object.values(this.boxes)) {
      const [x, y, w, h] = box.box
      const lines = box.text || []
      c.add('back', 'rect', { x, y, width: w, height: h, rx: 8.0, fill: 'surface', stroke: WALL_EDGE, stroke_width: 1.0 })
      const [lx, ly] = box.label || [x + w / 2, y + h / 2 + 4.5]
      lines.forEach((line, i) => c.text(lx, ly + (i - (lines.length - 1) / 2) * 15, line))
    }
    const up = this.boxes.upper_body.box
    const arch = this.seg.get('arch')
    for (const sx of G.arch.stubs as number[]) {
      if (arch && arch.state === 'open') {
        c.part = 'Ao'
        c.tube('back', [[sx, up[1] + up[3]], [sx, Y_ARCH]], G.arch.stub_w, this.colour('arch'), 0, 'butt', null, 'arch branch')
        c.part = undefined
      }
    }
    // The heart's body: one wall-coloured shape under the four chambers, so
    // the gaps between chambers are the septa and the AV groove.
    const [a, v, la, lv] = ['RA', 'RV', 'LA', 'LV'].map(k => G.chambers[k].box as number[])
    const m = 5
    const outline: Point[] = [[a[0] - m, a[1] - m], [la[0] + la[2] + m, la[1] - m], [la[0] + la[2] + m, Y_VALVE],
      [lv[0] + lv[2] + m, Y_VALVE + 4], [lv[0] + lv[2] + m, lv[1] + lv[3] + m],
      [v[0] - m, v[1] + v[3] + m], [v[0] - m, Y_VALVE + 4], [a[0] - m, Y_VALVE]]
    c.add('wall', 'path', { d: Canvas.closedPath(outline, 9), fill: WALL, stroke: WALL_EDGE, stroke_width: 1.0 })
    for (const [name, ch] of Object.entries(this.ch)) {
      c.part = name
      c.add('chamber', 'rect', { x: ch.x, y: ch.y, width: ch.w, height: ch.h, rx: 7.0, fill: this.colour(name) })
    }
    c.part = undefined
    for (const [name, x] of Object.entries(G.av_valves as Record<string, number>)) this.drawAvValve(name, x)
    for (const s of this.seg.values()) this.drawSegment(s)
    for (const [x, state] of this.semilunar) {
      // The cusps belong to the trunk they sit in, so they fade with it.
      c.part = x === this.paX ? 'PA' : x === this.aoX ? 'Ao' : undefined
      if (state === 'open') {
        // Two cusps, sagging towards the ventricle.
        c.add('mark', 'path', { d: `M${f(x - 11)} ${f(Y_VALVE - 5)} q${f(5.5)} 8 ${f(11)} 0 q${f(5.5)} 8 ${f(11)} 0`,
          fill: 'none', stroke: ON_BLOOD, stroke_width: 1.8 })
      }
    }
    c.part = undefined
  }

  drawAvValve(name: string, x: number): void {
    const { c, Y_VALVE } = this
    const state = this.av[name]
    const atrium = name === 'tricuspid' ? 'RA' : 'LA'
    if (state === 'atresia') return                      // the mark is drawn by the feature
    // The valve's opening is drawn in its atrium's blood and selects the atrium.
    c.part = atrium
    const half = state === 'open' || state === 'displaced' ? 15 : 8
    c.add('chamber', 'rect', { x: x - half, y: Y_VALVE - 5.0, width: 2.0 * half, height: 10.0, fill: this.colour(atrium) })
    if (state === 'open') {
      for (const sgn of [-1, 1]) {                       // leaflets hang into the ventricle
        c.add('mark', 'line', { x1: x + sgn * half, y1: Y_VALVE + 3.0, x2: x + sgn * 7, y2: Y_VALVE + 13.0, stroke: ON_BLOOD, stroke_width: 1.8 })
      }
    }
    if (state !== 'displaced') c.arrow(x, Y_VALVE - 1, 90, 16)   // Ebstein draws its own to-and-fro arrow
    c.part = undefined
  }

  /** The printed number lines of a label, each with its role: [text, role]. */
  valueLines(name: string): [string, 'sat' | 'pressure'][] {
    const v = this.values[name] || {}
    let sat = v.sat
    if (typeof sat === 'number') sat = `${fmtG(sat)}%`
    const out: [string, 'sat' | 'pressure'][] = []
    if (sat) out.push([String(sat), 'sat'])
    if (v.p) out.push([v.p, 'pressure'])
    // Lab-only: a slider model's result shown beside the printed pressure
    // (models.json "beside_printed"), on a line of its own under it, since
    // one line holding both runs into the vessel beside the label.
    // heartkit.py has no such field, and no lesion file carries one.
    if (v.beside) out.push([v.beside, 'pressure'])
    return out
  }

  drawLabels(): void {
    const c = this.c
    for (const [name, ch] of Object.entries(this.ch)) {
      const o = this.labelOpts[name] || {}
      if (o.hide) continue
      const lines = this.valueLines(name)
      const x = o.at ? o.at[0] : ch.lx
      const y = o.at ? o.at[1] : (ch.ly || ch.y + ch.h / 2 + 5 - 8 * lines.length)
      c.part = name
      c.text(x, y, o.name ?? name, 14, 'middle', true, ON_BLOOD, 0, false, 'text', 'name')
      lines.forEach(([line, role], i) => c.text(x, y + 17 + i * 15, line, 12, 'middle', false, ON_BLOOD, 0, false, 'text', role))
    }
    const shown = new Set(['SVC', 'IVC', 'PVs', ...['PA', 'Ao'].filter(k => k in this.slot), ...Object.keys(this.values), ...Object.keys(this.labelOpts)])
    for (const name of [...shown].filter(k => k in this.slot).sort()) {
      const o = this.labelOpts[name] || {}
      if (o.hide) continue
      let [x, y, anchor] = this.slot[name]
      if (o.at) [x, y] = o.at
      anchor = o.anchor ?? anchor
      c.part = name
      c.text(x, y, o.name ?? name, 13, anchor, true, 'ink', 0, false, 'text', 'name')
      this.valueLines(name).forEach(([line, role], i) => c.text(x, y + 15 + i * 14, line, 12, anchor, false, 'ink', 0, false, 'text', role))
    }
    c.part = undefined
    if (this.spec.sample) c.text(396, 16, 'Sample', 12, 'end', false, 'muted', 0, true)
  }

  /** A callout: text lines separated by "|", with an optional leader. Callouts are names in the lab. */
  note(text: string, at: number[], anchor = 'start', to: number[] | null = null, onBlood = false, rot = 0, bold = false): void {
    const fill = onBlood ? ON_BLOOD : 'ink'
    text.split('|').forEach((line, i) => {
      if (rot) this.c.text(at[0] + i * 14, at[1], line, 12, anchor, bold, fill, rot, false, 'text', 'name')
      else this.c.text(at[0], at[1] + i * 14, line, 12, anchor, bold, fill, 0, false, 'text', 'name')
    })
    if (to) {
      const w = textWidth(text.split('|')[0], 12)
      const sx = at[0] + (anchor === 'start' ? -4 : anchor === 'end' ? 4 : (to[0] < at[0] ? -w / 2 - 4 : w / 2 + 4))
      this.c.add('mark', 'line', { x1: sx, y1: at[1] - 4.0, x2: to[0], y2: to[1], stroke: fill, stroke_width: 1.0 }, undefined, 'name')
    }
  }

  /**
   * The same legend in every figure: the three blood colours always (the
   * contrast between them is the point), then only the marks this figure
   * uses, in a fixed order.
   */
  drawLegend(): number {
    const c = this.c
    const items: [string, BloodKind | null, string][] = LEGEND_BLOOD.map(([k, label]) => ['blood', k, label])
    for (const [key, label] of [['surgical', 'Surgical material'], ['closed', 'Closed or removed'], ['obstruction', 'Obstruction']]) {
      if (this.used.has(key)) items.push([key, null, label])
    }
    let x = 8.0
    let y = this.bottom + 24.0
    for (const [kind, k, label] of items) {
      const wd = 18 + textWidth(label, 12) + 14
      if (x + wd > this.W) { x = 8.0; y += 20 }
      if (kind === 'blood') {
        c.add('legend', 'rect', { x, y: y - 10, width: 13.0, height: 13.0, rx: 3.0, fill: BLOOD[k as BloodKind] })
      } else if (kind === 'surgical') {
        c.add('legend', 'rect', { x: x + 1, y: y - 9, width: 11.0, height: 11.0, rx: 2.0, fill: SURG_FILL, stroke: SURG, stroke_width: 2.5 })
      } else if (kind === 'closed') {
        c.add('legend', 'rect', { x: x + 0.7, y: y - 9.3, width: 11.6, height: 11.6, rx: 2.0, fill: 'none', stroke: 'muted', stroke_width: 1.4, stroke_dasharray: '4 3' })
      } else {
        c.add('legend', 'polygon', { fill: MARK, points: `${f(x)},${f(y - 10)} ${f(x)},${f(y + 3)} ${f(x + 6)},${f(y - 3.5)}` })
        c.add('legend', 'polygon', { fill: MARK, points: `${f(x + 13)},${f(y - 10)} ${f(x + 13)},${f(y + 3)} ${f(x + 7)},${f(y - 3.5)}` })
      }
      c.text(x + 18, y + 1, label, 12, 'start', false, 'ink', 0, false, 'legend')
      x += wd
    }
    const vals = Object.values(this.values)
    const sats = vals.some(v => v.sat !== undefined && v.sat !== null)
    const press = vals.some(v => v.p)
    // Explain "m" only when a mean pressure ("m 12") is actually printed.
    // A lab model's pressure printed beside the figure's own counts too.
    const means = vals.some(v => String(v.p || '').startsWith('m') || String(v.beside || '').startsWith('m'))
    const ptext = means ? 'pressures in mmHg (m = mean)' : 'pressures in mmHg'
    const units = ([['% = oxygen saturation', sats], [ptext, press]] as [string, boolean][]).filter(([, on]) => on).map(([t]) => t).join('; ')
    if (units) {
      y += 20
      c.text(8, y + 1, units, 12, 'start', false, 'muted', 0, false, 'legend')
    }
    return y + 12
  }

  build(): Drawing {
    const feats = (this.spec.features || []).map((ft, index) => ({ ft: { ...ft }, index }))
    for (const { ft } of feats) {
      if (!(ft.kind in FEATURES)) throw new Error(`unknown feature ${JSON.stringify(ft.kind)}; known: ${Object.keys(FEATURES).sort().join(', ')}`)
    }
    // Stable sort: anatomy first, then the lesion's own order.
    const ordered = feats.slice().sort((a, b) => FEATURES[a.ft.kind].stage - FEATURES[b.ft.kind].stage)
    // Parts are listed in the lesion's own order, not the drawing order.
    const featureParts: (Part | undefined)[] = new Array(feats.length)
    for (const { ft, index } of ordered) {
      // Callouts and extra arrows annotate the drawing; they are not parts of
      // the heart, so a tap on one selects nothing.
      const isPart = !NOT_PARTS.has(ft.kind)
      const id = `f:${ft.id ?? index}`
      // Everything a feature draws belongs to it, so a tap on a band or a
      // shunt names the band or the shunt.
      this.c.part = isPart ? id : undefined
      this.c.textRole = 'name'
      const targets = applyFeature(this, ft, id)
      this.c.part = undefined
      this.c.textRole = undefined
      if (!isPart) continue
      const title = featureTitle(ft, feats.some(x => x.ft.kind === 'fetal'))
      featureParts[index] = {
        id, type: 'feature', label: typeof ft.label === 'string' && ft.label ? ft.label : title, title, blood: [],
        ...(typeof ft.note === 'string' && ft.note ? { note: ft.note } : {}), targets,
      }
    }
    this.drawBase()
    this.drawLabels()
    for (const n of this.spec.notes || []) {
      this.note(n.text, n.at, n.anchor ?? 'start', n.to ?? null, n.on_blood ?? false, n.rot ?? 0, n.bold ?? false)
    }
    const height = this.drawLegend()
    let title = this.spec.title
    if (this.spec.sample && !title.toLowerCase().startsWith('sample')) title = `Sample: ${title}`
    const order = new Map(LAYERS.map((l, i) => [l, i]))
    const elements: Element[] = this.c.elements
      .map((el, i) => ({ el, i }))
      .sort((a, b) => (order.get(a.el.layer)! - order.get(b.el.layer)!) || a.i - b.i)
      .map(({ el }) => el)
    return {
      name: this.spec.name, title, alt: this.spec.alt, sources: [...(this.spec.sources || [])], width: this.W, height, elements,
      parts: [...this.anatomyParts(elements), ...featureParts.filter((p): p is Part => !!p)], checks: this.c.lint(height),
    }
  }

  /** The chambers and vessels on the drawing, with the data printed against them. */
  anatomyParts(elements: Element[]): Part[] {
    const drawn = new Set(elements.map(e => e.part).filter(Boolean))
    const out: Part[] = []
    const numbers = (key: string) => {
      const lines = this.valueLines(key)
      const sat = lines.find(([, r]) => r === 'sat')?.[0]
      const p = lines.find(([, r]) => r === 'pressure')?.[0]
      // The value's own note (figures/README.md: values.<label>.note), shown
      // when the part is tapped; the drawing never prints it.
      const raw = this.values[key]?.note
      const note = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined
      return { ...(sat ? { sat } : {}), ...(p ? { p } : {}), ...(note ? { note } : {}) }
    }
    const label = (key: string) => this.labelOpts[key]?.name ?? key
    for (const name of Object.keys(this.ch)) {
      if (!drawn.has(name)) continue
      out.push({ id: name, type: 'chamber', label: label(name), title: CHAMBER_TITLES[name], blood: [this.kind(name)], ...numbers(name), targets: [] })
    }
    const vessels = new Map<string, BloodKind[]>()
    for (const s of this.seg.values()) {
      if (!s.part || s.part.startsWith('f:') || s.state === 'hidden') continue
      const kinds = vessels.get(s.part) || []
      if (s.state === 'open' && !kinds.includes(this.kind(s.name))) kinds.push(this.kind(s.name))
      vessels.set(s.part, kinds)
    }
    // A label can be drawn for a part with no segment of its own (a renamed
    // or moved label); it is still a part, with no blood to show.
    for (const id of drawn) {
      if (id && !id.startsWith('f:') && !(id in this.ch) && !vessels.has(id)) vessels.set(id, [])
    }
    for (const [key, kinds] of vessels) {
      if (!drawn.has(key)) continue
      const title = this.partTitle[key] || VESSEL_TITLES[key]
      if (!title) throw new Error(`no name for the vessel part ${key}`)
      out.push({ id: key, type: 'vessel', label: label(key), title, blood: kinds, ...numbers(key), targets: [] })
    }
    return out
  }
}

/**
 * Build one lesion (already resolved, see load.ts) into a drawing. The
 * lesion is copied first: features write label options into it, and the
 * caller's data must stay as loaded, since the same heart is drawn again for
 * every theme and every change.
 */
export function buildHeart(lesion: Lesion, geometry: Geometry): Drawing {
  for (const key of ['name', 'title', 'alt'] as const) {
    if (!lesion[key]) throw new Error(`a lesion needs ${JSON.stringify(key)}`)
  }
  return new Heart(JSON.parse(JSON.stringify(lesion)), geometry).build()
}
