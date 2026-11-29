import { f, textWidth } from './format'
import type { Element, Layer, Point, Role } from './types'

type AttrValue = string | number | null | undefined

/**
 * SVG output as a list of elements, in layers (heartkit `Canvas`).
 *
 * Elements are kept as data rather than text so the lab can switch roles
 * (arrows, names, numbers) off without drawing again, and so a native app
 * can map them onto its own SVG components. Attribute order and number
 * formatting follow heartkit exactly: the golden tests compare the two
 * drawers' SVG byte for byte.
 */
export class Canvas {
  readonly elements: Element[] = []
  /** (x0, y0, x1, y1, string) of every text, for the checks. */
  readonly texts: [number, number, number, number, string][] = []
  /** (x0, y0, x1, y1, name): tubes that text must not sit on. */
  readonly obstacles: [number, number, number, number, string][] = []
  /** The part the next elements belong to (set while a part is drawn). */
  part: string | undefined
  /** The role the next texts take, where a caller does not give one. */
  textRole: Role | undefined

  constructor(readonly width: number) {}

  add(layer: Layer, tag: string, attrs: Record<string, AttrValue>, text?: string, role?: Role): void {
    const out: [string, string][] = []
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue
      out.push([k.replace(/_/g, '-'), typeof v === 'number' ? f(v) : v])
    }
    const el: Element = { layer, tag, attrs: out }
    if (text !== undefined) el.text = text
    if (this.part !== undefined) el.part = this.part
    if (role !== undefined) el.role = role
    this.elements.push(el)
  }

  /** A polyline with rounded corners (a quadratic through each corner). */
  static path(pts: Point[], r = 0): string {
    if (r <= 0 || pts.length < 3) return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
    for (let i = 1; i < pts.length - 1; i++) {
      const [p, q, b] = corner(pts[i - 1], pts[i], pts[i + 1], r)
      d += `L${f(p[0])} ${f(p[1])}Q${f(b[0])} ${f(b[1])} ${f(q[0])} ${f(q[1])}`
    }
    const last = pts[pts.length - 1]
    return d + `L${f(last[0])} ${f(last[1])}`
  }

  /** A closed polygon with every corner rounded. */
  static closedPath(pts: Point[], r: number): string {
    const n = pts.length
    let d = ''
    for (let i = 0; i < n; i++) {
      const [p, q, b] = corner(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n], r)
      d += `${d ? 'L' : 'M'}${f(p[0])} ${f(p[1])}Q${f(b[0])} ${f(b[1])} ${f(q[0])} ${f(q[1])}`
    }
    return d + 'z'
  }

  stroke(layer: Layer, pts: Point[], w: number, colour: string, r = 0, cap = 'butt', dash?: string): void {
    this.add(layer, 'path', {
      d: Canvas.path(pts, r), fill: 'none', stroke: colour, stroke_width: w,
      stroke_linecap: cap, stroke_linejoin: 'round', stroke_dasharray: dash,
    })
  }

  /**
   * A vessel: a thick stroke in its blood colour. `halo` is a list of
   * polylines (or true for the whole path) outlined in the background, so a
   * vessel crossing in front of another reads as over/under, not a junction.
   */
  tube(layer: Layer, pts: Point[], w: number, colour: string, r = 0, cap = 'butt', halo: Point[][] | boolean | null = null, name = ''): void {
    for (const hp of halo === true ? [pts] : (halo || [])) this.stroke(layer, hp, w + 5, 'bg', r)
    this.stroke(layer, pts, w, colour, r, cap)
    this.block(pts, w, name)
  }

  /**
   * A closed or removed vessel: only its dashed outline remains, as two
   * offset edges and two ends, so whatever lies behind still shows through.
   * A background halo keeps the dashes legible on blood.
   */
  dashedTube(layer: Layer, pts: Point[], w: number, name = ''): void {
    const sides: Point[][] = []
    for (const sgn of [-1, 1]) {
      const side: Point[] = []
      pts.forEach(([x, y], i) => {
        // Offset each point along the normal of its neighbouring run(s).
        const [ax, ay] = pts[Math.max(i - 1, 0)]
        const [bx, by] = pts[Math.min(i + 1, pts.length - 1)]
        const n = Math.hypot(bx - ax, by - ay) || 1.0
        side.push([x - sgn * (by - ay) / n * w / 2, y + sgn * (bx - ax) / n * w / 2])
      })
      sides.push(side)
    }
    const d = Canvas.path(sides[0].concat(sides[1].slice().reverse())) + 'z'
    this.add(layer, 'path', { d, fill: 'none', stroke: 'bg', stroke_width: 3.4 })
    this.add(layer, 'path', { d, fill: 'none', stroke: 'muted', stroke_width: 1.4, stroke_dasharray: '4 3' })
    this.block(pts, w, name)
  }

  block(pts: Point[], w: number, name: string): void {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i]
      const [bx, by] = pts[i + 1]
      const ex = Math.abs(by - ay) >= Math.abs(bx - ax) ? w / 2 : 0
      const ey = Math.abs(bx - ax) > Math.abs(by - ay) ? w / 2 : 0
      this.obstacles.push([Math.min(ax, bx) - ex, Math.min(ay, by) - ey, Math.max(ax, bx) + ex, Math.max(ay, by) + ey, name])
    }
  }

  /** A flow arrow centred on (x, y); ang in degrees, 0 = right, 90 = down. */
  arrow(x: number, y: number, ang: number, length = 14.0, colour = 'bg', both = false, layer: Layer = 'arrow', head = 3.6): void {
    // Degrees to radians as Python's math.radians does it (x * (pi / 180)),
    // so the cosines, and so the printed points, agree to the last digit.
    const c = Math.cos(ang * (Math.PI / 180))
    const s = Math.sin(ang * (Math.PI / 180))
    const hl = Math.min(6.5, length * 0.55)
    const tip = (sign: number): Point => {
      const tx = x + sign * c * length / 2
      const ty = y + sign * s * length / 2
      const bx = tx - sign * c * hl
      const by = ty - sign * s * hl
      this.add(layer, 'polygon', {
        fill: colour,
        points: `${f(tx)},${f(ty)} ${f(bx - s * head)},${f(by + c * head)} ${f(bx + s * head)},${f(by - c * head)}`,
      }, undefined, 'arrow')
      return [bx, by]
    }
    const [hx, hy] = tip(1)
    const [tx, ty] = both ? tip(-1) : [x - c * length / 2, y - s * length / 2]
    if (Math.hypot(hx - tx, hy - ty) > 1) {
      this.add(layer, 'line', { x1: tx, y1: ty, x2: hx, y2: hy, stroke: colour, stroke_width: 2.0 }, undefined, 'arrow')
    }
  }

  text(x: number, y: number, s: string, size = 12, anchor = 'middle', bold = false, fill = 'ink', rot = 0,
    italic = false, layer: Layer = 'text', role: Role | undefined = this.textRole): void {
    const wd = textWidth(s, size, bold)
    const x0 = x - (anchor === 'middle' ? wd / 2 : anchor === 'end' ? wd : 0)
    let box: [number, number, number, number] = [x0, y - size * 0.78, x0 + wd, y + size * 0.22]
    // Only quarter turns are used: swap the box about the anchor.
    if (rot) box = [x - size * 0.78, y - (x0 + wd - x), x + size * 0.22, y + (x - x0)]
    this.texts.push([...box, s])
    this.add(layer, 'text', {
      x, y, font_size: size, text_anchor: anchor === 'start' ? null : anchor,
      font_weight: bold ? 700 : null, font_style: italic ? 'italic' : null, fill,
      transform: rot ? `rotate(${rot} ${f(x)} ${f(y)})` : null,
    }, s, role)
  }

  /**
   * Problems a render would show: clipped text, text on text, text on a
   * vessel. Looking at the drawing is still required; this catches the cheap
   * ones first and names them.
   */
  lint(height: number): string[] {
    const out = new Set<string>()
    const q = (s: string) => `'${s}'`
    this.texts.forEach(([x0, y0, x1, y1, s], i) => {
      if (x0 < 1 || x1 > this.width - 1 || y0 < 0 || y1 > height) out.add(`text ${q(s)} leaves the figure`)
      for (const [a0, b0, a1, b1, t] of this.texts.slice(i + 1)) {
        if (Math.min(x1, a1) - Math.max(x0, a0) > 1 && Math.min(y1, b1) - Math.max(y0, b0) > 1) out.add(`text ${q(s)} overlaps text ${q(t)}`)
      }
      for (const [a0, b0, a1, b1, name] of this.obstacles) {
        if (Math.min(x1, a1) - Math.max(x0, a0) > 1.5 && Math.min(y1, b1) - Math.max(y0, b0) > 1.5) out.add(`text ${q(s)} sits on ${name || 'a vessel'}`)
      }
    })
    return [...out].sort()
  }
}

/** The two ends of a rounded corner at b, and b itself as the control point. */
function corner(a: Point, b: Point, c: Point, r: number): [Point, Point, Point] {
  const [ax, ay] = a
  const [bx, by] = b
  const [cx, cy] = c
  const la = Math.hypot(ax - bx, ay - by)
  const lc = Math.hypot(cx - bx, cy - by)
  const ra = Math.min(r, la / 2)
  const rc = Math.min(r, lc / 2)
  return [[bx + (ax - bx) * ra / la, by + (ay - by) * ra / la], [bx + (cx - bx) * rc / lc, by + (cy - by) * rc / lc], [bx, by]]
}
