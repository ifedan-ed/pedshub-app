// PedsHub's figures are SVG, drawn on the phone by react-native-svg, which
// draws less of SVG than a browser does. Two things most figures use are
// rewritten into what it does draw, so a figure looks as it does on the web:
//
//  - Arrowheads: markers with orient="auto-start-reverse" (SVG 2). Android's
//    renderer reads any orient but "auto" as a number and throws, which
//    closes the app. It only differs from "auto" where a line starts, so a
//    figure with an arrow at the start gets its own turned copy of the marker.
//  - Label halos: paint-order="stroke" puts the white outline under the
//    letters. Without it the outline is drawn over them and the label washes
//    out, so each such element is drawn twice: outline first, letters on top.
//
// scripts/figure-check.mjs runs a folder of figures through this and compares
// each with its original in a browser.

const attr = (attrs: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(attrs)?.[1];
const num = (attrs: string, name: string, fallback: number) => {
  const v = parseFloat(attr(attrs, name) ?? "");
  return Number.isFinite(v) ? v : fallback;
};

const REVERSE = /\sorient\s*=\s*["']auto-start-reverse["']/;
const UNDER = /\spaint-order\s*=\s*["']\s*stroke\b[^"']*["']/;

function arrowheads(xml: string): string {
  if (!xml.includes("auto-start-reverse")) return xml;
  const atStart = new Set<string>();
  for (const m of xml.matchAll(/marker-start\s*=\s*["']url\(#([^)"']+)\)["']/g)) atStart.add(m[1]);
  const turned = new Set<string>();
  let out = xml.replace(/<marker\b([^>]*)>([\s\S]*?)<\/marker>/g, (whole, attrs: string, body: string) => {
    if (!REVERSE.test(attrs)) return whole;
    const auto = attrs.replace(REVERSE, ' orient="auto"');
    const id = attr(attrs, "id");
    if (!id || !atStart.has(id)) return `<marker${auto}>${body}</marker>`;
    // Half a turn about the middle of the marker's box, which keeps the
    // drawing inside the box; the anchor point turns with it.
    const box = attr(attrs, "viewBox")?.trim().split(/[\s,]+/).map(Number);
    const [x0, y0, w, h] = box && box.length === 4 && box.every(Number.isFinite)
      ? box : [0, 0, num(attrs, "markerWidth", 3), num(attrs, "markerHeight", 3)];
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    const copy = auto
      .replace(/\sid\s*=\s*["'][^"']*["']/, ` id="${id}--start"`)
      .replace(/\srefX\s*=\s*["'][^"']*["']/, "")
      .replace(/\srefY\s*=\s*["'][^"']*["']/, "");
    turned.add(id);
    return `<marker${auto}>${body}</marker>` +
      `<marker${copy} refX="${2 * cx - num(attrs, "refX", 0)}" refY="${2 * cy - num(attrs, "refY", 0)}">` +
      `<g transform="rotate(180 ${cx} ${cy})">${body}</g></marker>`;
  });
  if (turned.size) {
    out = out.replace(/marker-start\s*=\s*["']url\(#([^)"']+)\)["']/g, (m, id: string) => (turned.has(id) ? `marker-start="url(#${id}--start)"` : m));
  }
  return out;
}

function halos(xml: string): string {
  if (!xml.includes("paint-order")) return xml;
  const twice = (tag: string, attrs: string, rest: string) => {
    const plain = attrs.replace(UNDER, "");
    const letters = /\sstroke\s*=/.test(plain) ? plain.replace(/\sstroke\s*=\s*["'][^"']*["']/, ' stroke="none"') : `${plain} stroke="none"`;
    return `<${tag}${plain}${rest}<${tag}${letters}${rest}`;
  };
  return xml
    .replace(/<text\b([^>]*[^/])>([\s\S]*?)<\/text>/g, (whole, attrs: string, body: string) => (UNDER.test(attrs) ? twice("text", attrs, `>${body}</text>`) : whole))
    .replace(/<(path|rect|circle|ellipse|line|polyline|polygon|text|use)\b([^>]*?)\/>/g, (whole, tag: string, attrs: string) => (UNDER.test(attrs) ? twice(tag, attrs, "/>") : whole));
}

/** A figure's SVG as react-native-svg draws it the way a browser would. */
export function phoneSvg(xml: string): string {
  return halos(arrowheads(xml));
}
