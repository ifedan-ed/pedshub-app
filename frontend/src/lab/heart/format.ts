/**
 * Number and text formatting shared by the heart drawer.
 *
 * The drawer is a port of the content workspace's Python drawer
 * (cardiology/tools/heartkit.py) and must print the same SVG for the same
 * lesion, byte for byte, so that a lesion looks the same in an article and in
 * the lab. These helpers reproduce Python's own formatting where JavaScript's
 * differs: "%.1f" rounds an exact tie to even, "%g" drops trailing zeros.
 */

/** Coordinates to one decimal, without a trailing ".0" (heartkit `f`). */
export function f(n: number): string {
  let s = n.toFixed(1)
  // toFixed rounds an exact tie (x.25, x.75) away from zero; Python's "%.1f"
  // rounds it to even. Only quarters can be exact ties at one decimal, and
  // for them n * 10 is exact.
  if (Number.isInteger(n * 4) && !Number.isInteger(n * 2)) {
    const lo = Math.floor(n * 10)
    s = ((lo % 2 === 0 ? lo : lo + 1) / 10).toFixed(1)
  }
  // Python prints a negative zero with its sign; toFixed drops it.
  if (Object.is(n, -0)) s = '-0.0'
  return s.endsWith('.0') ? s.slice(0, -2) : s
}

/** Python's "%g": six significant digits, no trailing zeros. */
export function g(n: number): string {
  if (n === 0) return '0'
  const exp = Math.floor(Math.log10(Math.abs(n)))
  if (exp < -4 || exp >= 6) {
    const [m, e] = n.toExponential(5).split('e')
    const mant = m.includes('.') ? m.replace(/\.?0+$/, '') : m
    const ev = Number(e)
    return `${mant}e${ev < 0 ? '-' : '+'}${String(Math.abs(ev)).padStart(2, '0')}`
  }
  const s = n.toFixed(Math.max(0, 5 - exp))
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

/** Escape text for an SVG attribute or text node (heartkit `esc`). */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const UPPER = /\p{Lu}/u

/**
 * Rough advance width for a Helvetica-like face. It only has to be good
 * enough to wrap the legend and to catch clipped or colliding labels before a
 * person looks; the same table as heartkit, so both wrap at the same place.
 */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0
  for (const ch of s) {
    if ("il.,;:'|!".includes(ch)) w += 0.26
    else if (' /-()ft'.includes(ch)) w += 0.31
    else if ('mwMW%'.includes(ch)) w += 0.86
    else if (UPPER.test(ch)) w += 0.69
    else w += 0.55
  }
  return w * size * (bold ? 1.06 : 1.0)
}
