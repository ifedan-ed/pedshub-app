import { f } from './format'
import { Segment } from './segment'
import { BLOOD, MARK, ON_BLOOD, SURG, SURG_FILL } from './tokens'
import type { Heart, Site } from './heart'
import type { ArrowSpec, BloodKind, Layer, LesionFeature, Point } from './types'

/*
 * The features: defects, obstructions and operations, one small function
 * each, registered by name with their parameters and defaults, ported from
 * heartkit.py section 4. A feature takes the heart and its own parameters
 * from the lesion file; its positions come from the geometry file
 * ("features"). It may change the vessels before they are drawn, draw on a
 * layer, or both.
 *
 * Unknown or missing parameters are errors, as they are in Python (a
 * keyword the function does not take): a misspelt parameter in a lesion
 * file must fail loudly, not be drawn as if it were absent.
 */

type Params = Record<string, any>                         // eslint-disable-line @typescript-eslint/no-explicit-any
type FeatureFn = (h: Heart, p: Params) => void

/** A required parameter: no default, as in the Python signature. */
const REQUIRED = Symbol('required')

interface FeatureDef { stage: number; params: Record<string, unknown>; fn: FeatureFn; targets?: (h: Heart, p: Params) => string[] }

/**
 * Registered features. Stage 0 features rebuild the anatomy (which vessel
 * stands on which column, the fetal extras) and so run before the others,
 * whatever order the lesion lists them in; stage 2 features attach to
 * vessels and so run after everything that can resize one.
 */
export const FEATURES: Record<string, FeatureDef> = {}

function feature(name: string, params: Record<string, unknown>, fn: FeatureFn, stage = 1, targets?: FeatureDef['targets']): void {
  FEATURES[name] = { stage, params, fn, targets }
}

/**
 * Run one feature (with its `kind`, `id` and `note` still on it) and return
 * the chamber and vessel parts it acts on, for the lab to highlight with it.
 */
export function applyFeature(h: Heart, ft: LesionFeature, id: string): string[] {
  const def = FEATURES[ft.kind]
  const p: Params = {}
  for (const [k, v] of Object.entries(ft)) {
    // id and note belong to the reader of the data (the lab shows them).
    if (k === 'kind' || k === 'id' || k === 'note') continue
    if (!(k in def.params)) throw new Error(`feature ${ft.kind} (${id}) takes no parameter ${JSON.stringify(k)}; it takes: ${Object.keys(def.params).join(', ') || 'none'}`)
    p[k] = v
  }
  for (const [k, d] of Object.entries(def.params)) {
    if (k in p) continue
    if (d === REQUIRED) throw new Error(`feature ${ft.kind} (${id}) needs ${JSON.stringify(k)}`)
    p[k] = d
  }
  def.fn(h, p)
  return def.targets ? def.targets(h, p) : []
}

// ---- shared pieces ---------------------------------------------------------

/**
 * Shunt direction as an arrow angle. "LR" is left heart to right heart (or
 * aorta to pulmonary artery), as shunts are named clinically.
 */
function flowAngle(flow: string, lr: number, rl: number): number {
  if (!['LR', 'RL', 'both'].includes(flow)) throw new Error(`flow must be LR, RL or both, not ${JSON.stringify(flow)}`)
  return flow === 'RL' ? rl : lr
}

const ptsOf = (path: number[][]): Point[] => path.map(p => [p[0], p[1]] as Point)
const arrowsOf = (path: number[][]): ArrowSpec[] => path.map(p => [p[0], p[1], p[2]] as ArrowSpec)

function bloodColour(kind: string): string {
  if (!(kind in BLOOD)) throw new Error(`blood must be arterial, venous or mixed, not ${JSON.stringify(kind)}`)
  return BLOOD[kind as BloodKind]
}

/**
 * Surgical tube: amber wall with the blood it carries inside, so flow can
 * still be traced by colour through a shunt or conduit.
 */
function graft(h: Heart, pts: Point[], w = 12.0, blood: string = 'arterial', arrows: ArrowSpec[] = [], r = 10.0,
  layer: Layer = 'over', name = 'graft', cap = 'round'): void {
  h.used.add('surgical')
  const c = h.c
  c.stroke(layer, pts, w + 4, 'bg', r, cap)
  c.stroke(layer, pts, w, SURG, r, cap)
  c.stroke(layer, pts, w - 5, bloodColour(blood), r, cap)
  c.block(pts, w, name)
  for (const [x, y, ang] of arrows) c.arrow(x, y, ang, 8.0, ON_BLOOD, false, 'arrow', 3.0)
}

const pointList = (pts: Point[]) => pts.map(([a, b]) => `${f(a)},${f(b)}`).join(' ')

/** Stenosis: two wedges biting into the lumen from its walls. */
function pinch(h: Heart, x: number, y: number, orient: string, w: number, layer: Layer = 'mark'): void {
  h.used.add('obstruction')
  const d = w * 0.36
  const half = w / 2 + 1.5
  for (const sgn of [-1, 1]) {
    const pts: Point[] = orient === 'v'
      ? [[x + sgn * half, y - 6.5], [x + sgn * half, y + 6.5], [x + sgn * (half - d), y]]
      : [[x - 6.5, y + sgn * half], [x + 6.5, y + sgn * half], [x, y + sgn * (half - d)]]
    h.c.add(layer, 'polygon', { fill: MARK, stroke: 'bg', stroke_width: 0.8, points: pointList(pts) })
  }
}

/** Atresia: a solid plate across the lumen. */
function bar(h: Heart, x: number, y: number, orient: string, w: number, layer: Layer = 'mark'): void {
  h.used.add('obstruction')
  const half = w / 2 + 3
  const [a, b]: Point[] = orient === 'v' ? [[x - half, y], [x + half, y]] : [[x, y - half], [x, y + half]]
  for (const [colour, sw] of [['bg', 7.5], [MARK, 5.0]] as [string, number][]) {
    h.c.add(layer, 'line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: colour, stroke_width: sw, stroke_linecap: 'round' })
  }
}

/** An anastomosis or suture line across a vessel. */
function suture(h: Heart, x: number, y: number, w: number): void {
  h.used.add('surgical')
  h.c.add('mark', 'line', { x1: x - w / 2 - 2, y1: y, x2: x + w / 2 + 2, y2: y, stroke: SURG, stroke_width: 3.0, stroke_dasharray: '4 2' })
}

/**
 * A hole in either septum: a channel of blood across the wall. Closure
 * replaces the channel with amber material; "created" (septostomy,
 * septectomy) keeps the channel and dashes where the wall used to be.
 */
function septalDefect(h: Heart, y: number, size: number, flow: string, blood: string, closure: unknown, created: unknown,
  label: string | null, labelAt: [number, number, string] | null, rlAngle = 0): void {
  const c = h.c
  const X = h.X_SEPT
  const x0 = X - 9
  const x1 = X + 9
  if (closure === 'patch') {
    h.used.add('surgical')
    c.add('over', 'rect', { x: X - 4.5, y: y - size / 2 - 3, width: 9.0, height: size + 6.0, rx: 2.0, fill: SURG_FILL, stroke: SURG, stroke_width: 2.5 })
  } else if (closure === 'device') {
    h.used.add('surgical')   // a double disc: two plates joined by a waist
    for (const dx of [-6.5, 6.5]) {
      c.add('over', 'line', { x1: X + dx, y1: y - size / 2 - 5, x2: X + dx, y2: y + size / 2 + 5, stroke: SURG, stroke_width: 3.5, stroke_linecap: 'round' })
    }
    c.add('over', 'rect', { x: X - 6.5, y: y - size / 4, width: 13.0, height: size / 2.0, fill: SURG })
  } else if (closure) {
    throw new Error(`closure must be patch or device, not ${JSON.stringify(closure)}`)
  } else {
    c.add('over', 'rect', { x: x0, y: y - size / 2, width: x1 - x0, height: size, fill: bloodColour(blood) })
    if (created) {
      h.used.add('closed')
      c.add('mark', 'line', { x1: X, y1: y - size / 2, x2: X, y2: y + size / 2, stroke: ON_BLOOD, stroke_width: 1.6, stroke_dasharray: '3 3' })
    }
    c.arrow(X, y, flowAngle(flow, 180, rlAngle), 26.0, ON_BLOOD, flow === 'both')
  }
  if (label && labelAt) c.text(labelAt[0], labelAt[1], label, 12, labelAt[2], true, ON_BLOOD)
}

function sizeOf(h: Heart, size: string): number {
  if (!(size in h.G.defect_size)) throw new Error(`size must be one of ${Object.keys(h.G.defect_size).join(', ')}`)
  return Number(h.G.defect_size[size])
}

/** A shunt carries its source chamber's blood unless the lesion says otherwise. */
function shuntBlood(h: Heart, flow: string, left: string, right: string, blood: string | null): string {
  return blood || (flow === 'both' ? 'mixed' : h.kind(flow === 'LR' ? left : right))
}

function named(h: Heart, of: string): string[] {
  const names = [...h.seg.entries()].filter(([k, s]) => k === of || s.group === of).map(([k]) => k)
  if (!names.length) throw new Error(`no vessel called ${JSON.stringify(of)}; known: ${[...h.seg.keys()].sort().join(', ')}`)
  return names
}

/** The lab parts a feature acting on `of` (a chamber, group or segment) touches. */
function partsOf(h: Heart, of: string): string[] {
  if (of in h.ch) return [of]
  const parts = [...h.seg.entries()].filter(([k, s]) => k === of || s.group === of).map(([, s]) => s.part)
  return [...new Set(parts.filter((p): p is string => !!p))]
}

// ---- anatomy (stage 0) -------------------------------------------------------

feature('tga', {}, (h) => {
  // Transposed great arteries: aorta from the RV, pulmonary trunk from the LV.
  h.arteries(h.X_L, h.X_R)
}, 0)

feature('truncus', {}, (h) => {
  // One common trunk astride the septum, giving the branch pulmonary
  // arteries and continuing as the aorta. Add a vsd feature under it.
  h.arteries(h.X_C, null, true)
  h.labelOpts.Ao = h.labelOpts.Ao || {}
  if (!('name' in h.labelOpts.Ao)) h.labelOpts.Ao.name = 'Truncus'
  h.partTitle.Ao = 'Common arterial trunk'
}, 0)

feature('override', {}, (h) => {
  // Aortic root moved over the ventricular septum (tetralogy).
  h.arteries(Number(h.G.columns.override), h.paX)
}, 0)

feature('fetal', {}, (h) => {
  // The fetal extras: placenta, umbilical vein, ductus venosus through the
  // liver, umbilical arteries. The lower IVC and the umbilical vessels become
  // segments of their own so each can carry its own blood colour and number.
  const g = h.FG.fetal
  const x = h.X_CAVA
  h.boxes.liver = { box: g.liver.box, text: ['Liver'], label: g.liver.label }
  h.boxes.placenta = { ...g.placenta }
  h.boxes.lower_body = { ...g.lower_body }
  const body = h.body
  const by = body[1] + body[3] / 2
  const join = g.ivc_join_y
  h.seg.set('IVC', new Segment('IVC', [[x, join], [x, h.G.cava.ra_bottom]], h.W_CAVA, 'IVC', 'front', null, arrowsOf(g.ivc_arrows), 0, 'mixed'))
  h.seg.set('IVC_low', new Segment('IVC_low', [[x, body[1]], [x, join]], h.W_CAVA, 'IVC_low', 'front', null, arrowsOf(g.ivc_low_arrows), 0, 'venous'))
  h.seg.set('UV', new Segment('UV', ptsOf(g.uv.path), g.uv.w, 'UV', 'front', null, arrowsOf(g.uv.arrows), 10, 'arterial'))
  h.seg.set('DV', new Segment('DV', ptsOf(g.dv.path), g.dv.w, 'DV', 'front', null, arrowsOf(g.dv.arrows), 8, 'arterial'))
  h.seg.set('UA', new Segment('UA', ptsOf(g.ua.path), g.ua.w, 'UA', 'back', null, arrowsOf(g.ua.arrows), 0, 'mixed'))
  const dao = h.seg.get('DAo')!
  dao.pts = [[h.X_DAO, h.G.dao.top_y], [h.X_DAO, by], [body[0] + body[2], by]]
  dao.arrows = arrowsOf(g.dao_arrows)
  for (const [k, v] of Object.entries(g.slots as Record<string, [number, number, string]>)) h.slot[k] = [v[0], v[1], v[2]]
}, 0)

feature('norwood', { septectomy: true }, (h, p) => {
  // Norwood stage 1: the pulmonary trunk, disconnected from the branch
  // arteries, becomes the neo-aorta and is joined to the small native aorta
  // and a patched arch; the atrial septum is removed. The source of
  // pulmonary flow is a separate feature (bt_shunt or sano).
  const g = h.FG.norwood
  h.used.add('surgical')
  h.arteries(h.X_L, null)
  // The native ascending aorta: a thin vessel that now fills backwards to
  // feed the coronaries. Drawn first: the arch covers its upper end.
  const native = new Segment('native_Ao', [[h.X_R, h.Y_ROOT], [h.X_R, h.Y_ARCH + h.W_TRUNK / 2 + 2]], g.native_w, 'Ao', 'front', true)
  native.part = h.c.part
  h.seg = new Map([['native_Ao', native], ...[...h.seg].filter(([k]) => k !== 'native_Ao')])
  h.site.aortic = [h.X_R, h.Y_VALVE, 'v', 10]
  h.c.stroke('over', ptsOf(g.patch), 3.0, SURG, 10, 'butt', '5 2')   // arch patch, inner curve
  if (p.septectomy) FEATURES.asd.fn(h, { ...FEATURES.asd.params, size: 'large', flow: 'LR', created: 'septectomy', label: false })
  h.labelOpts.Ao = h.labelOpts.Ao || {}
  if (!('name' in h.labelOpts.Ao)) h.labelOpts.Ao.name = 'Neo-Ao'
  h.partTitle.Ao = 'Neo-aorta'
}, 0)

// ---- defects -----------------------------------------------------------------

feature('asd', { type: 'secundum', size: 'moderate', flow: 'LR', blood: null, closure: null, created: null, label: true }, (h, p) => {
  // Atrial septal defect, foramen ovale, or an opening made on purpose
  // (created = "septostomy" | "septectomy").
  if (!(p.type in h.G.asd)) throw new Error(`asd type must be one of ${Object.keys(h.G.asd).filter(k => k !== 'label_y').join(', ')}`)
  const y = Number(h.G.asd[p.type])
  const sz = sizeOf(h, p.size)
  const text = typeof p.label === 'string' ? p.label : p.label ? ({ pfo: 'PFO', fo: 'FO' } as Record<string, string>)[p.type] ?? 'ASD' : null
  septalDefect(h, y, sz, p.flow, shuntBlood(h, p.flow, 'LA', 'RA', p.blood), p.closure, p.created, null, null)
  // In ink above the heart, between the trunks: text across the septum
  // would sit half on the wall and vanish in one theme.
  if (text) h.c.text(h.X_SEPT, h.G.asd.label_y, text, 12, 'middle', true)
}, 1, (h) => ['RA', 'LA'])

feature('vsd', { type: 'perimembranous', size: 'large', flow: 'LR', blood: null, closure: null, label: true, y: null }, (h, p) => {
  // y (optional) overrides the height of the hole on the septum, so that
  // several muscular defects can be drawn one below the other.
  if (p.y === null && !(p.type in h.G.vsd)) throw new Error(`vsd type must be one of ${Object.keys(h.G.vsd).join(', ')}`)
  const y = Number(p.y === null ? h.G.vsd[p.type] : p.y)
  const sz = sizeOf(h, p.size)
  const text = typeof p.label === 'string' ? p.label : p.label ? 'VSD' : null
  // Under an overriding aorta a right-to-left shunt leaves by the aorta, so
  // its arrow points up into the root, not across into the LV.
  const up = h.aoX !== null && Math.abs(h.aoX - h.X_SEPT) < 20 && y < 380
  septalDefect(h, y, sz, p.flow, shuntBlood(h, p.flow, 'LV', 'RV', p.blood), p.closure, null, text,
    [h.X_SEPT + 12, y + sz / 2 + 13, 'start'], up ? 318 : 0)
}, 1, () => ['RV', 'LV'])

feature('avsd', { flow: 'LR', blood: null, label: 'AVSD' }, (h, p) => {
  // Complete atrioventricular septal defect: primum ASD and inlet VSD as one
  // central hole, bridged by a common valve.
  const c = h.c
  const g = h.FG.avsd
  const [x, y, w, ht] = (g.hole as number[]).map(Number)
  const av = h.G.av_valves
  c.add('over', 'rect', { x, y, width: w, height: ht, rx: 4.0, fill: bloodColour(shuntBlood(h, p.flow, 'LA', 'RA', p.blood)) })
  c.add('mark', 'path', { d: `M${f(av.tricuspid + 15)} ${f(h.Y_VALVE + 2)} Q${f(h.X_SEPT)} ${f(h.Y_VALVE + 12)} ${f(av.mitral - 15)} ${f(h.Y_VALVE + 2)}`,
    fill: 'none', stroke: ON_BLOOD, stroke_width: 2.0 })
  for (const ay of g.arrow_y as number[]) c.arrow(h.X_SEPT, ay, flowAngle(p.flow, 180, 0), 22.0, ON_BLOOD, p.flow === 'both')
  if (p.label) c.text(g.label[0], g.label[1], p.label, 12, 'start', true, ON_BLOOD)
}, 1, () => ['RA', 'LA', 'RV', 'LV'])

feature('pda', { flow: 'LR', size: 'large', blood: null, stent: false, closure: null, label: true }, (h, p) => {
  // Ductus arteriosus between the left pulmonary artery and the aorta beyond
  // the arch branches. flow "RL" is pulmonary artery to aorta. Stage 2: it is
  // fitted between the vessels as they finally are (a small branch artery or
  // arch moves its ends), and drawn over the arch's halo.
  const g = h.G.ductus
  const X = h.X_DA
  const pts: Point[] = [[X, h.Y_PA - h.seg.get('LPA')!.w / 2 + 0.5], [X, h.Y_ARCH + h.seg.get('arch')!.w / 2 - 0.5]]
  if (!(p.size in g.w)) throw new Error(`pda size must be one of ${Object.keys(g.w).join(', ')}`)
  const w = Number(g.w[p.size])
  const kind = shuntBlood(h, p.flow, 'arch', 'LPA', p.blood)
  const arrows: ArrowSpec[] = [[X, g.arrow_y, flowAngle(p.flow, 90, 270)]]
  if (p.closure) {                                   // ligated, divided or plugged: outline only
    const da = new Segment('DA', pts, w, 'DA', 'over')
    da.state = 'divided'
    da.part = h.c.part
    h.seg.set('DA', da)
    if (p.closure === 'device') {
      h.used.add('surgical')
      h.c.add('over', 'rect', { x: X - w / 2 - 1, y: g.arrow_y - 7.0, width: w + 2, height: 14.0, rx: 3.0, fill: SURG })
    }
  } else if (p.stent) {
    graft(h, pts, w + 4, kind, arrows, 0, 'over', 'ductal stent', 'butt')
  } else {
    const da = new Segment('DA', pts, w, 'DA', 'over', null, arrows, 0, kind as BloodKind)
    da.part = h.c.part
    h.seg.set('DA', da)
  }
  if (p.label) h.c.text(g.label[0], g.label[1], typeof p.label === 'string' ? p.label : p.stent ? 'Stent' : 'PDA', 12, 'start', true)
}, 2)

feature('tapvr', { type: 'supracardiac', blood: 'arterial' }, (h, p) => {
  // Total anomalous pulmonary venous drainage: the veins meet in a
  // confluence behind the left atrium and leave by another route.
  const g = h.FG.tapvr
  if (!['supracardiac', 'cardiac', 'infracardiac'].includes(p.type)) throw new Error('tapvr type must be supracardiac, cardiac or infracardiac')
  const PV = h.G.pulmonary_veins
  PV.x.forEach((px: number, i: number) => {
    const s = h.seg.get(`PV${i}`)!
    s.pts = [[px, PV.y[0]], [px, g.confluence_y]]
    s.arrows = []
  })
  const r = g[p.type]
  const vv = new Segment('VV', ptsOf(r.path), 9, 'VV', r.layer, true, arrowsOf(r.arrows), 9, p.blood)
  vv.part = h.c.part
  h.seg.set('VV', vv)
  h.labelOpts.PVs = h.labelOpts.PVs || {}
  if (!('hide' in h.labelOpts.PVs)) h.labelOpts.PVs.hide = true
  if (p.type === 'supracardiac') {
    // The vertical vein climbs where the right column's label sits.
    for (const [k, [sx, sy, anchor]] of Object.entries(h.slot)) {
      if ((k === 'PA' || k === 'Ao') && anchor === 'start' && sx > h.X_R) h.slot[k] = [h.FG.rv_pa_conduit.trunk_label_x, sy, 'start']
    }
  }
}, 1, () => ['PVs'])

feature('azygos_continuation', { label: 'Azygos vein', hepatic_label: 'Hepatic veins', blood: null }, (h, p) => {
  // Interrupted inferior vena cava with azygos continuation (left
  // isomerism): lower-body blood climbs the azygos vein, behind the root of
  // the right lung, to the SVC; only the hepatic veins enter the atrium from
  // below. Put it before glenn and fontan in the lesion file.
  const g = h.FG.azygos_continuation
  const ivc = h.seg.get('IVC')!
  const kind = p.blood || h.kind('IVC')
  h.boxes.liver = JSON.parse(JSON.stringify(g.liver))
  const top = g.liver.box[1]
  // What is left of the IVC lane is the hepatic veins: liver to atrium.
  ivc.pts = [[h.X_CAVA, Number(top)], [h.X_CAVA, h.G.cava.ra_bottom]]
  ivc.r = 0.0
  ivc.w = Number(g.hepatic_w)
  ivc.arrows = [g.hepatic_arrow as ArrowSpec]
  ;(g.parts as { path: number[][]; arrows: number[][] }[]).forEach((part, i) => {
    const s = new Segment(`azygos${i}`, ptsOf(part.path), g.w, 'IVC', 'front', null, arrowsOf(part.arrows), 10, kind)
    s.part = h.c.part
    h.seg.set(`azygos${i}`, s)
  })
  // The usual SVC and IVC label places are taken by the azygos vein.
  h.slot.SVC = [g.svc_slot[0], g.svc_slot[1], g.svc_slot[2]]
  delete h.slot.IVC
  if (p.label) h.note(p.label, g.label, 'middle', null, false, -90, true)
  if (p.hepatic_label) h.note(p.hepatic_label, g.hepatic_label, 'start', null, false, 0, true)
}, 1, () => ['IVC'])

feature('vessel', { path: REQUIRED, width: 10, blood: 'mixed', arrows: [], layer: 'front', halo: true, radius: 8, name: 'vessel', divided: false }, (h, p) => {
  // Escape hatch: any other vessel (a collateral, a persistent left SVC),
  // given as a path in figure coordinates.
  const s = new Segment(p.name, ptsOf(p.path), Number(p.width), p.name, p.layer, p.halo, arrowsOf(p.arrows), p.radius, p.blood)
  s.state = p.divided ? 'divided' : 'open'
  s.part = h.c.part
  h.seg.set(p.name, s)
})

// ---- obstructions and size -------------------------------------------------------

function place(h: Heart, at: unknown): Site {
  if (typeof at === 'string') {
    if (!(at in h.site)) throw new Error(`no site ${JSON.stringify(at)}; known: ${Object.keys(h.site).sort().join(', ')}`)
    return h.site[at]
  }
  const a = at as unknown[]
  return [Number(a[0]), Number(a[1]), a.length > 2 ? String(a[2]) : 'v', a.length > 3 ? Number(a[3]) : h.W_TRUNK]
}

/** Record the state on a valve so the base drawing leaves its normal leaflets out. */
function obstruct(h: Heart, at: unknown, state: string): Site {
  const s = place(h, at)
  if (typeof at !== 'string') return s           // a free position is no valve
  if (at in h.av) h.av[at] = state
  else if ((at === 'pulmonary' || at === 'aortic') && h.semilunar.has(s[0])) h.semilunar.set(s[0], state)
  return s
}

/** The chamber or vessel a named obstruction site sits in. */
const SITE_PART: Record<string, string> = {
  pulmonary: 'PA', subpulmonary: 'RV', aortic: 'Ao', subaortic: 'LV', tricuspid: 'RA', mitral: 'LA',
  RPA: 'PA', LPA: 'PA', coarctation: 'Ao',
}
const siteTargets = (_h: Heart, p: Params) => (typeof p.at === 'string' && SITE_PART[p.at] ? [SITE_PART[p.at]] : [])

feature('stenosis', { at: REQUIRED }, (h, p) => {
  const [x, y, orient, w] = obstruct(h, p.at, 'stenosis')
  pinch(h, x, y, orient, typeof p.at === 'string' && p.at in h.av ? 16 : w)
}, 1, siteTargets)

feature('atresia', { at: REQUIRED }, (h, p) => {
  const [x, y, orient, w] = obstruct(h, p.at, 'atresia')
  bar(h, x, y, orient, w)
}, 1, siteTargets)

feature('av_patch', { at: 'tricuspid', fenestrated: true, label: null }, (h, p) => {
  // A surgical patch sewn across an atrioventricular valve opening (the
  // Starnes operation closes the tricuspid opening this way): an amber plate
  // where the valve was. A fenestrated patch has a small hole in its middle,
  // through which the excluded ventricle can empty. heartkit.py av_patch.
  const [x, y, , w] = obstruct(h, p.at, 'atresia')
  h.used.add('surgical')
  const half = w / 2 + 3
  // One plate, or two halves with the fenestration between them.
  const runs: Array<[number, number]> = p.fenestrated ? [[x - half, x - 3.5], [x + 3.5, x + half]] : [[x - half, x + half]]
  for (const [a, b] of runs) {
    for (const [colour, sw] of [['bg', 7.5], [SURG, 5.0]] as Array<[string, number]>) {
      h.c.add('mark', 'line', { x1: a, y1: y, x2: b, y2: y, stroke: colour, stroke_width: sw, stroke_linecap: 'round' })
    }
  }
  if (p.label) h.c.text(x, y + 20, p.label, 12, 'middle', false, ON_BLOOD)
}, 1, siteTargets)

feature('hypoplasia', { of: REQUIRED, factor: 0.5 }, (h, p) => {
  // A small chamber or vessel. A ventricle keeps its top edge and septal
  // side, so its valves and outflow stay attached and the wall looks thick.
  const ch = h.ch[p.of]
  if (ch) {
    const nw = ch.w * 0.84
    const nh = ch.h * Math.max(p.factor, 0.42)
    if (p.of === 'RV' || p.of === 'RA') ch.x += ch.w - nw
    ch.w = nw
    ch.h = nh
    ch.lx += p.of === 'RV' || p.of === 'RA' ? 6 : -6
    return
  }
  for (const k of named(h, p.of)) {
    const s = h.seg.get(k)!
    s.w *= p.factor
    if (s.w < 9) s.arrows = []           // no room for an arrow in a thread of a vessel
  }
}, 1, (h, p) => partsOf(h, p.of))

feature('hypertrophy', { of: 'RV', by: 7.0 }, (h, p) => {
  // A thick wall: the cavity shrinks away from its free wall and apex.
  const ch = h.ch[p.of]
  if (!ch) throw new Error(`hypertrophy of must be a chamber, not ${JSON.stringify(p.of)}`)
  if (p.of === 'RV') ch.x += p.by
  ch.w -= p.by
  ch.h -= p.by
}, 1, (_h, p) => [p.of])

feature('retrograde', { of: REQUIRED }, (h, p) => {
  // Blood runs backwards in a vessel: its flow arrows are turned round.
  for (const k of named(h, p.of)) {
    const s = h.seg.get(k)!
    s.arrows = s.arrows.map(([x, y, ang]) => [x, y, (ang + 180) % 360] as ArrowSpec)
  }
}, 1, (h, p) => partsOf(h, p.of))

feature('divide', { of: REQUIRED }, (h, p) => {
  // Ligate or divide a vessel: it is drawn as a dashed outline.
  for (const k of named(h, p.of)) {
    const s = h.seg.get(k)!
    s.state = 'divided'
    if (k === 'MPA') {
      // The outline stops under the branch arteries, and a divided trunk has
      // no working valve to draw.
      s.pts[s.pts.length - 1] = [s.pts[s.pts.length - 1][0], h.Y_PA + h.W_BR / 2 + 2]
      h.semilunar.set(s.pts[0][0], 'closed')
    }
  }
}, 1, (h, p) => partsOf(h, p.of))

// ---- operations ----------------------------------------------------------------

feature('bt_shunt', { blood: null, label: 'BT shunt' }, (h, p) => {
  // Modified Blalock-Taussig-Thomas shunt: innominate artery to right pulmonary artery.
  const g = h.FG.bt_shunt
  graft(h, ptsOf(g.path), 11, p.blood || h.kind('arch'), arrowsOf(g.arrows), 10.0, 'over', 'BT shunt', 'butt')
  if (p.label) h.c.text(g.label[0], g.label[1], p.label, 12, 'middle', true)
})

feature('central_shunt', { blood: null, label: null }, (h, p) => {
  // Ascending aorta to main pulmonary artery. No room between the trunks for
  // its name, so it has no default label.
  const g = h.FG.central_shunt
  const a = h.aoX as number
  const pa = h.paX as number
  const sgn = a > pa ? 1 : -1
  graft(h, [[a - sgn * 11, g.y], [pa + sgn * 11, g.y]], 11, p.blood || h.kind('AAo'),
    [[(a + pa) / 2, g.y, sgn > 0 ? 180 : 0]], 0, 'over', 'central shunt')
  if (p.label) h.note(p.label, g.label, 'middle', null, false, 0, true)
})

/**
 * Shared by Sano, Rastelli and the conduit repairs: a tube from the RV body
 * to the right pulmonary artery, up a lane outside the right atrium (the one
 * an extracardiac Fontan uses; the two never coexist).
 */
function rvPaConduit(h: Heart, blood: string | null, name: string): void {
  const g = h.FG.rv_pa_conduit
  graft(h, ptsOf(g.path), 12, blood || h.kind('RV'), arrowsOf(g.arrows), 10, 'over', name, 'butt')
  // The conduit feeds the right pulmonary artery at its lung end, so blood
  // runs from there towards the right lung and, the other way, towards the left.
  const rpa = h.seg.get('RPA')!
  rpa.arrows = rpa.arrows.map(([x, y]) => [x, y, x < g.x ? 180 : 0] as ArrowSpec)
}

/** Beside the lane, turned to read along it, as the Fontan's is. */
function conduitLabel(h: Heart, text: string): void {
  h.note(text, h.FG.rv_pa_conduit.label, 'middle', null, false, -90, true)
}

feature('sano', { blood: null, label: true }, (h, p) => {
  rvPaConduit(h, p.blood, 'Sano conduit')
  if (p.label) conduitLabel(h, typeof p.label === 'string' ? p.label : 'Sano')
})

feature('pa_band', { label: 'Band', at: null }, (h, p) => {
  // Pulmonary artery band, on the trunk; at = "RPA" or "LPA" bands a branch
  // artery instead (the hybrid stage 1 bands both).
  h.used.add('surgical')
  if (p.at) {
    // A branch artery runs across the figure, so the band is upright: bite
    // the lumen in from above and below, then tie.
    const [bx, by, , bw] = place(h, p.at)
    for (const sgn of [-1, 1]) {
      h.c.add('over', 'rect', { x: bx - 8.5, y: by + sgn * (bw / 2 - 1.5) - 3.5, width: 17.0, height: 7.0, rx: 3.0, fill: 'bg' })
    }
    h.c.add('over', 'rect', { x: bx - 3.5, y: by - bw / 2 + 3, width: 7.0, height: bw - 6.0, rx: 2.0, fill: SURG })
    if (p.label) h.note(p.label, [bx, by + bw / 2 + 14], 'middle', null, false, 0, true)
    return
  }
  const g = h.FG.pa_band
  const x = h.paX as number
  const W = h.W_TRUNK
  // The band narrows the trunk: bite the lumen in from both sides, then tie.
  for (const sgn of [-1, 1]) {
    h.c.add('over', 'rect', { x: x + sgn * (W / 2 - 1.5) - 3.5, y: g.y - 5.0, width: 7.0, height: 17.0, rx: 3.0, fill: 'bg' })
  }
  h.c.add('over', 'rect', { x: x - W / 2 + 3, y: Number(g.y), width: W - 6, height: 7.0, rx: 2.0, fill: SURG })
  if (p.label) {
    // Beside the band on the inner side: the outer side holds the PA's numbers.
    const inner = x < h.X_SEPT ? 1 : -1
    h.note(p.label, [x + inner * (W / 2 + 4), g.y + 8], inner > 0 ? 'start' : 'end', null, false, 0, true)
  }
}, 1, () => ['PA'])

feature('glenn', { label: 'Glenn' }, (h, p) => {
  // Bidirectional Glenn: SVC joined end-to-side to the right pulmonary
  // artery, the SVC-RA junction divided. Flow goes to both lungs.
  const up = h.seg.get('SVC_up')!
  const low = h.seg.get('SVC_low')!
  up.halo = null                                   // a junction now, not a crossing
  low.pts = [[h.X_CAVA, h.Y_PA + h.W_BR / 2 + 3], [h.X_CAVA, h.G.cava.ra_top - 5]]
  low.state = 'divided'
  const rpa = h.seg.get('RPA')!
  const gaps = h.G.branch_pa.arrow_x as number[]
  rpa.arrows = [[gaps[0], h.Y_PA, 180] as ArrowSpec].concat(gaps.slice(1).filter(gx => gx < rpa.pts[0][0] - 20).map(gx => [gx, h.Y_PA, 0] as ArrowSpec))
  suture(h, h.X_CAVA, h.Y_PA - h.W_BR / 2 - 2, h.W_CAVA)
  if (p.label) h.note(p.label, h.FG.glenn.label, 'start', null, false, 0, true)
}, 1, () => ['SVC', 'PA'])

feature('fontan', { fenestration: false, blood: null, label: 'Fontan conduit' }, (h, p) => {
  // Extracardiac Fontan: a conduit from the IVC up the outside of the right
  // atrium to the right pulmonary artery; the IVC-RA junction is divided.
  const g = h.FG.fontan
  const ivc = h.seg.get('IVC')!
  const kind = p.blood || h.kind('IVC')
  ivc.pts = ivc.pts.filter(pt => pt[1] > g.ivc_cut_y).concat([[h.X_CAVA, g.ivc_cut_y]])
  ivc.arrows = [g.ivc_arrow as ArrowSpec]
  const stub = new Segment('IVC_stub', ptsOf(g.stub), h.W_CAVA, 'IVC')
  stub.state = 'divided'
  h.seg.set('IVC_stub', stub)
  graft(h, ptsOf(g.path), 16, kind, arrowsOf(g.arrows), 10, 'front', 'Fontan conduit', 'butt')
  if (p.fenestration) {
    // A small hole from conduit to atrium: a right-to-left pop-off.
    const y = Number(g.fenestration_y)
    const x = Number(g.lane_x)
    h.c.add('over', 'rect', { x: x + 4, y: y - 4, width: 14.0, height: 8.0, fill: bloodColour(kind) })
    h.c.arrow(x + 12, y, 0, 16.0, ON_BLOOD, false, 'arrow', 3.2)
  }
  if (p.label) h.note(p.label, g.label, 'middle', null, false, -90, true)
}, 1, () => ['IVC', 'PA'])

feature('arterial_switch', {}, (h) => {
  // After the arterial switch: the trunks stand on their proper ventricles
  // again; amber lines are the suture lines and the buttons are the
  // coronaries moved across to the new aorta.
  const g = h.FG.arterial_switch
  const c = h.c
  for (const x of [h.aoX, h.paX]) suture(h, x as number, g.suture_y, h.W_TRUNK)
  const y = Number(g.coronary_y)
  for (const sgn of [-1, 1]) {
    const x = (h.aoX as number) + sgn * h.W_TRUNK / 2
    const stub: Point[] = [[x, y], [x + sgn * 13, y + 7]]
    c.stroke('over', stub, 7.0, 'bg', 0, 'round')        // they lie on the atria: outline them
    c.stroke('over', stub, 4.0, BLOOD[h.kind('AAo')], 0, 'round')
    c.add('mark', 'circle', { cx: x, cy: y, r: 4.0, fill: SURG_FILL, stroke: SURG, stroke_width: 2.0 })
  }
}, 1, () => ['Ao', 'PA'])

feature('rastelli', { blood: null }, (h, p) => {
  // Rastelli: a patch inside the RV tunnels LV blood through the VSD to the
  // aorta (which stands on the RV), and a conduit joins RV to pulmonary artery.
  h.used.add('surgical')
  const c = h.c
  const a = h.aoX as number
  const [top, low, side] = h.FG.rastelli.tunnel_y as number[]
  const S = h.X_SEPT
  const tunnel: Point[] = [[a - 15, top], [S + 4, top], [S + 4, low], [S - 16, low], [a - 15, side]]
  c.add('over', 'polygon', { fill: BLOOD[h.kind('LV')], points: pointList(tunnel) })
  c.stroke('over', [[S - 2, low + 1], [S - 16, low + 1], [a - 16, side + 1], [a - 16, top + 1]], 3.0, SURG, 4)
  c.arrow(S - 6, (top + low) / 2 + 3, 200, 20.0)
  rvPaConduit(h, p.blood, 'RV-PA conduit')
}, 1, () => ['RV', 'LV', 'Ao', 'PA'])

feature('rvot_patch', { transannular: true }, (h, p) => {
  // Tetralogy repair: a patch widening the RV outflow, carried across the
  // valve ring when transannular.
  h.used.add('surgical')
  const g = h.FG.rvot_patch
  const x = h.paX as number
  const top = p.transannular ? g.top_y : h.Y_ROOT + 1
  const low = g.bottom_y
  const pts: Point[] = [[x, top], [x + 8, top + 14], [x + 8, low - 14], [x, low], [x - 8, low - 14], [x - 8, top + 14]]
  h.c.add('mark', 'polygon', { fill: SURG_FILL, fill_opacity: 0.85, stroke: SURG, stroke_width: 2.2, stroke_linejoin: 'round', points: pointList(pts) })
  if (p.transannular) h.semilunar.set(x, 'patched')   // the valve ring is opened: no cusps drawn
}, 1, () => ['RV', 'PA'])

feature('rvot_stent', { across_valve: true, blood: null }, (h, p) => {
  // A stent placed by catheter in the RV outflow tract: it holds the
  // infundibulum open, and the pulmonary valve too when carried across it.
  const g = h.FG.rvot_stent
  const x = h.paX as number
  const top = p.across_valve ? g.valve_to_y : g.to_y
  graft(h, [[x, g.from_y], [x, top]], 15, p.blood || h.kind('RV'), [[x, (g.from_y + top) / 2, 270]], 0, 'mark', 'RVOT stent', 'butt')
  if (p.across_valve) h.semilunar.set(x, 'stented')   // the cusps are pinned open: none drawn
}, 1, () => ['RV', 'PA'])

feature('prosthetic_valve', { at: 'pulmonary' }, (h, p) => {
  // A replacement valve: its sewing ring cut in section at the vessel wall,
  // its cusps in the surgical colour.
  const [x, y, , w] = obstruct(h, p.at, 'prosthetic')
  h.used.add('surgical')
  const half = w / 2
  for (const sgn of [-1, 1]) {
    h.c.add('mark', 'rect', { x: x + sgn * half - 2.5, y: y - 8.0, width: 5.0, height: 9.0, rx: 1.5, fill: SURG, stroke: 'bg', stroke_width: 0.8 })
  }
  const q = (half - 2) / 2
  h.c.add('mark', 'path', { d: `M${f(x - half + 2)} ${f(y - 5)} q${f(q)} 8 ${f(2 * q)} 0 q${f(q)} 8 ${f(2 * q)} 0`, fill: 'none', stroke: SURG, stroke_width: 2.6 })
}, 1, siteTargets)

feature('root_graft', { at: 'pulmonary', blood: null }, (h, p) => {
  // A valved tube sewn in place of the root of a trunk (the homograft of a
  // Ross operation). The trunk's own flow arrow still shows through.
  if (p.at !== 'pulmonary' && p.at !== 'aortic') throw new Error(`root_graft at must be pulmonary or aortic, not ${JSON.stringify(p.at)}`)
  const [x, y] = obstruct(h, p.at, 'prosthetic')      // no native cusps drawn
  const g = h.FG.root_graft
  const W = h.W_TRUNK
  graft(h, [[x, Number(g.from_y)], [x, Number(g.to_y)]], W, p.blood || h.kind(p.at === 'pulmonary' ? 'MPA' : 'AAo'), [], 0, 'over', 'root graft', 'butt')
  const q = (W / 2 - 4) / 2
  h.c.add('mark', 'path', { d: `M${f(x - W / 2 + 4)} ${f(y - 5)} q${f(q)} 8 ${f(2 * q)} 0 q${f(q)} 8 ${f(2 * q)} 0`, fill: 'none', stroke: SURG, stroke_width: 2.6 })
}, 1, siteTargets)

feature('flow', { of: REQUIRED, arrows: REQUIRED }, (h, p) => {
  // Replace one segment's flow arrows, for a vessel whose blood runs another
  // way than the layout assumes (a branch artery filled from the duct).
  if (!h.seg.has(p.of)) throw new Error(`no segment ${JSON.stringify(p.of)}; known: ${[...h.seg.keys()].sort().join(', ')}`)
  h.seg.get(p.of)!.arrows = arrowsOf(p.arrows)
})

feature('ebstein', { label: 'Atrialised RV' }, (h, p) => {
  // Ebstein anomaly: the tricuspid leaflets open low in the right ventricle;
  // the annulus stays (drawn open, without leaflets), the leaflets are drawn
  // lower with a two-headed arrow for the regurgitation.
  const g = h.FG.ebstein
  const c = h.c
  const x = h.G.av_valves.tricuspid
  const y = h.Y_VALVE + g.dy
  h.av.tricuspid = 'displaced'
  for (const sgn of [-1, 1]) c.add('mark', 'line', { x1: x + sgn * g.half, y1: y - 9.0, x2: x + sgn * 8, y2: y + 5.0, stroke: ON_BLOOD, stroke_width: 1.8 })
  c.arrow(x, y - 3, 90, 20.0, ON_BLOOD, true)
  if (p.label) c.text(g.label[0], g.label[1], p.label, 12, g.label[2], false, ON_BLOOD)
  h.ch.RV.ly = g.rv_label_y
}, 1, () => ['RA', 'RV'])

feature('atrial_switch', { label: 'Baffle' }, (h, p) => {
  // Atrial switch (Mustard or Senning), with tga: a trouser-shaped baffle
  // carries caval blood across the right atrium to the mitral valve; pulmonary
  // venous blood passes over it to the tricuspid valve. Each channel is cut
  // where a great artery passes in front of the atria.
  const g = h.FG.atrial_switch
  const c = h.c
  h.used.add('surgical')
  h.used.add('closed')
  const ra = h.ch.RA
  const la = h.ch.LA
  const ven = BLOOD[h.kind('SVC')]
  const art = BLOOD[h.kind('PVs')]
  const gap = h.W_TRUNK / 2 + 3
  const S = h.X_SEPT
  /** x0..x1 without the strips where the trunks stand. */
  const runs = (x0: number, x1: number): [number, number][] => {
    const out: [number, number][] = []
    let a = x0
    for (const tx of [h.aoX, h.paX].filter((t): t is number => t !== null).sort((m, n) => m - n)) {
      if (a < tx - gap && tx - gap < x1) out.push([a, tx - gap])
      if (tx - gap < x1) a = Math.max(a, tx + gap)
    }
    return a < x1 ? out.concat([[a, x1]]) : out
  }
  // Pulmonary venous channel: along the top of the left atrium to the right atrium.
  const top = la.y
  const ph = Number(g.pv_h)
  for (const [a, b] of runs(S - 4, la.x + la.w)) {
    c.add('over', 'rect', { x: a, y: top, width: b - a, height: ph, fill: art })
    c.add('over', 'line', { x1: a, y1: top + ph, x2: b, y2: top + ph, stroke: SURG, stroke_width: 3.0 })
  }
  c.arrow(S + 2, top + ph / 2, 180, 16.0)
  // Systemic venous baffle: a leg to each vena cava, and the waist across to the mitral valve.
  const lw = Number(g.leg_w)
  const ty = Number(g.waist_y)
  const tw = Number(g.waist_w)
  c.add('over', 'rect', { x: ra.x, y: ra.y, width: lw, height: ra.h, rx: 7.0, fill: ven })
  c.add('over', 'line', { x1: ra.x + lw, y1: ra.y + 2, x2: ra.x + lw, y2: ty - tw / 2, stroke: SURG, stroke_width: 3.0 })
  c.add('over', 'line', { x1: ra.x + lw, y1: ty + tw / 2, x2: ra.x + lw, y2: ra.y + ra.h - 2, stroke: SURG, stroke_width: 3.0 })
  for (const [a, b] of runs(ra.x + lw - 1, S + 4)) {
    c.add('over', 'rect', { x: a, y: ty - tw / 2, width: b - a, height: tw, fill: ven })
    for (const yy of [ty - tw / 2, ty + tw / 2]) c.add('over', 'line', { x1: a, y1: yy, x2: b, y2: yy, stroke: SURG, stroke_width: 3.0 })
  }
  for (const ax of g.waist_arrows as number[]) c.arrow(ax, ty, 0, 14.0)
  if (p.label) c.text(g.label[0], g.label[1], p.label, 12, g.label[2], true, ON_BLOOD)
}, 1, () => ['RA', 'LA'])

feature('truncus_repair', { blood: null, label: 'RV-PA conduit' }, (h, p) => {
  // Repair of a common arterial trunk, with truncus and a patched vsd: the
  // branch pulmonary arteries are taken off the trunk (the amber patch), so
  // the trunk now crosses them as the aorta, and a conduit supplies them.
  h.used.add('surgical')
  h.seg.get('AAo')!.halo = true                    // a crossing now, not a junction
  const x = h.aoX as number
  h.c.add('mark', 'rect', { x: x - 6.0, y: h.Y_PA - 8.0, width: 12.0, height: 16.0, rx: 2.0, fill: SURG_FILL, stroke: SURG, stroke_width: 2.2 })
  rvPaConduit(h, p.blood, 'RV-PA conduit')
  const gaps = h.G.branch_pa.arrow_x as number[]
  const cx = h.FG.rv_pa_conduit.x
  h.seg.get('RPA')!.arrows = gaps.filter(gx => gx < x - 20).map(gx => [gx, h.Y_PA, gx < cx ? 180 : 0] as ArrowSpec)
  if (p.label) conduitLabel(h, p.label)
}, 1, () => ['Ao', 'PA'])

feature('suture', { at: REQUIRED, width: null }, (h, p) => {
  // A suture line or anastomosis across a vertical vessel at [x, y], or
  // across a horizontal one (the aortic arch) at [x, y, "h"].
  const w = p.width === null ? h.W_TRUNK : Number(p.width)
  if (p.at.length > 2 && p.at[2] === 'h') {          // the vessel runs left-right: the line stands upright
    const x = Number(p.at[0])
    const y = Number(p.at[1])
    h.used.add('surgical')
    h.c.add('mark', 'line', { x1: x, y1: y - w / 2 - 2, x2: x, y2: y + w / 2 + 2, stroke: SURG, stroke_width: 3.0, stroke_dasharray: '4 2' })
    return
  }
  suture(h, Number(p.at[0]), Number(p.at[1]), w)
})

feature('note', { text: REQUIRED, at: REQUIRED, anchor: 'start', to: null, on_blood: false, rot: 0, bold: false }, (h, p) => {
  h.note(p.text, p.at, p.anchor, p.to, p.on_blood, p.rot, p.bold)
})

feature('arrow', { at: REQUIRED, angle: REQUIRED, length: 14.0, on_blood: true, both: false }, (h, p) => {
  // An extra flow arrow, for streaming that the base arrows do not show.
  h.c.arrow(p.at[0], p.at[1], p.angle, p.length, p.on_blood ? ON_BLOOD : 'ink', p.both)
})
