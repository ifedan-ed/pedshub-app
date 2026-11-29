// A heart drawing (the website's drawer, @lab/heart) as react-native-svg
// elements. The drawer hands out its elements as data, attributes named as
// in SVG; the website joins them into markup, and here each becomes one
// react-native-svg element, so a tap lands on the part it belongs to rather
// than on one picture. No react-native import: the tests run it in Node.
import { shown } from "@lab/heart/svg";
import type { Drawing, Element, Layers, Theme } from "@lab/heart";

/** The tags the drawer writes, and nothing else: one it starts writing is a test failure, not a blank. */
export const TAGS = ["rect", "path", "polygon", "line", "circle", "text"] as const;
export type Tag = (typeof TAGS)[number];

/** One element, ready for react-native-svg. */
export interface Node {
  key: string;
  tag: Tag;
  props: Record<string, string | number | number[]>;
  text?: string;
  part?: string;
}

// SVG attribute → react-native-svg prop. Every attribute the drawer writes is
// listed, so a new one fails the tests instead of being dropped silently.
const PROPS: Record<string, string> = {
  x: "x", y: "y", width: "width", height: "height", rx: "rx",
  x1: "x1", y1: "y1", x2: "x2", y2: "y2", cx: "cx", cy: "cy", r: "r",
  d: "d", points: "points", transform: "transform",
  fill: "fill", "fill-opacity": "fillOpacity",
  stroke: "stroke", "stroke-width": "strokeWidth", "stroke-dasharray": "strokeDasharray",
  "stroke-linecap": "strokeLinecap", "stroke-linejoin": "strokeLinejoin",
  "font-size": "fontSize", "font-weight": "fontWeight", "font-style": "fontStyle", "text-anchor": "textAnchor",
};
const COLOURS = new Set(["fill", "stroke"]);
const NUMBERS = new Set(["x", "y", "width", "height", "rx", "x1", "y1", "x2", "y2", "cx", "cy", "r", "fill-opacity", "stroke-width", "font-size"]);

/** How much a part that is not kept shows, as on the website (explorer.highlightCss). */
export const FADED = 0.28;

/**
 * The drawing's elements under the switches, colours from the theme, every
 * part not in `keep` faded (none faded when `keep` is empty).
 */
export function svgNodes(drawing: Drawing, theme: Theme, layers: Layers, keep: readonly string[] = []): Node[] {
  const kept = new Set(keep);
  const out: Node[] = [];
  drawing.elements.forEach((el, i) => {
    if (!shown(el, layers)) return;
    out.push(node(el, i, theme, kept));
  });
  return out;
}

function node(el: Element, i: number, theme: Theme, kept: ReadonlySet<string>): Node {
  if (!(TAGS as readonly string[]).includes(el.tag)) throw new Error(`the heart drawer wrote a <${el.tag}>, which the app does not draw`);
  const props: Node["props"] = {};
  for (const [k, v] of el.attrs) {
    const name = PROPS[k];
    if (!name) throw new Error(`the heart drawer wrote ${k}="${v}", which the app does not draw`);
    if (COLOURS.has(k)) props[name] = v in theme ? theme[v] : v;
    else if (NUMBERS.has(k)) props[name] = Number(v);
    // "4 3": react-native-svg takes the dashes as numbers.
    else if (k === "stroke-dasharray") props[name] = v.split(/[\s,]+/).map(Number);
    else props[name] = v;
  }
  if (kept.size && el.part !== undefined && !kept.has(el.part)) props.opacity = FADED;
  const n: Node = { key: String(i), tag: el.tag as Tag, props };
  if (el.text !== undefined) n.text = el.text;
  if (el.part !== undefined) n.part = el.part;
  return n;
}
