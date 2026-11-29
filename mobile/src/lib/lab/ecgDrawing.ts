// An ECG from the website's drawer (@lab/ecg: twelveLead, strip) as
// react-native-svg elements. The drawer hands out paths and positions in
// paper millimetres; the website writes them as markup (ecg/svg.ts), and
// here each becomes one element of a list the screen maps one to one.
// No react-native import: the tests run it in Node.
//
// Line widths: the website keeps a trace the same weight at any zoom with
// vector-effect="non-scaling-stroke". The app knows the zoom (points per
// millimetre, fixed per screen width), so it divides the theme's screen
// widths by it instead, which every platform draws the same.
import { paperGrid, xAt, type EcgDrawing, type EcgTheme } from "@lab/ecg";
import type { Calipers, MarkShape } from "@lab/ecglab/view";
import { FONT_FAMILY } from "@lab/heart";

/** The tags this mapping writes, and nothing else. */
export const ECG_TAGS = ["rect", "path", "text", "line", "circle"] as const;
export type EcgTag = (typeof ECG_TAGS)[number];

/** One element, ready for react-native-svg (props already named as its props). */
export interface EcgNode {
  key: string;
  tag: EcgTag;
  props: Record<string, string | number | number[]>;
  text?: string;
}

// react-native-svg's props for these tags: a new one fails the tests rather
// than being dropped silently on a phone.
export const ECG_PROPS = new Set([
  "x", "y", "width", "height", "rx", "x1", "y1", "x2", "y2", "cx", "cy", "r", "d",
  "fill", "fillOpacity", "stroke", "strokeWidth", "strokeDasharray", "strokeLinejoin", "strokeLinecap",
  "fontSize", "fontWeight", "fontFamily", "opacity",
]);

// The labels' look, as the website's svg.ts writes it.
const LABEL_SIZE = 3.4;
const LABEL_WEIGHT = "600";

/**
 * The paper and its traces at `pxPerMm` points a millimetre: paper, small
 * and large squares, calibration pulses, the column ticks, every run and
 * every lead label. `font` names the labels' face where a font stack means
 * something (the web build); a phone's own face is used without one.
 */
export function ecgNodes(d: EcgDrawing, theme: EcgTheme, pxPerMm: number, font?: string): EcgNode[] {
  const w = (px: number) => px / pxPerMm;
  const { small, large } = paperGrid(d.width, d.height);
  const out: EcgNode[] = [{ key: "paper", tag: "rect", props: { x: 0, y: 0, width: d.width, height: d.height, fill: theme.paper } }];
  const line = (key: string, path: string, stroke: string, px: number, join?: string) => {
    if (!path) return;
    const props: EcgNode["props"] = { d: path, fill: "none", stroke, strokeWidth: w(px) };
    if (join) props.strokeLinejoin = join;
    out.push({ key, tag: "path", props });
  };
  line("small", small, theme.small, theme.smallWidth);
  line("large", large, theme.large, theme.largeWidth);
  line("cal", d.calibration, theme.trace, theme.traceWidth, "miter");
  line("ticks", d.ticks, theme.trace, theme.traceWidth);
  d.runs.forEach((r, i) => line(`run${i}`, r.d, theme.trace, theme.traceWidth, "round"));
  d.labels.forEach((l, i) => {
    const props: EcgNode["props"] = { x: l.x, y: l.y, fill: theme.label, fontSize: LABEL_SIZE, fontWeight: LABEL_WEIGHT };
    if (font) props.fontFamily = font;
    out.push({ key: `label${i}`, tag: "text", props, text: l.text });
  });
  return out;
}

/** The web build's font stack for the labels (the drawer's own). */
export const ECG_WEB_FONT = FONT_FAMILY;

/**
 * The worked answer's marks (markShapes, shared with the website) as
 * elements: an interval's dashed ends and its bar, an axis's two outlined
 * leads.
 */
export function markNodes(shapes: readonly MarkShape[], colour: string, pxPerMm: number): EcgNode[] {
  const w = (px: number) => px / pxPerMm;
  const out: EcgNode[] = [];
  shapes.forEach((m, i) => {
    if (m.kind === "box") {
      out.push({ key: `m${i}`, tag: "rect", props: { x: m.x, y: m.y, width: m.width, height: m.height, rx: 1, fill: "none", stroke: colour, strokeWidth: w(2) } });
      return;
    }
    const dash = [w(4), w(3)];
    out.push({ key: `m${i}a`, tag: "line", props: { x1: m.x1, x2: m.x1, y1: m.top, y2: m.bottom, stroke: colour, strokeWidth: w(1.5), strokeDasharray: dash } });
    out.push({ key: `m${i}b`, tag: "line", props: { x1: m.x2, x2: m.x2, y1: m.top, y2: m.bottom, stroke: colour, strokeWidth: w(1.5), strokeDasharray: dash } });
    out.push({ key: `m${i}c`, tag: "line", props: { x1: m.x1, x2: m.x2, y1: m.bar, y2: m.bar, stroke: colour, strokeWidth: w(2.5) } });
  });
  return out;
}

/** Radius of a caliper's handle in points: a 44 pt target is laid over it by the screen. */
export const HANDLE_PT = 7;

/**
 * The calipers as elements: the shaded span, each end's line and its round
 * handle at the top. Every row shares one time axis, so row 0 places them.
 */
export function caliperNodes(d: EcgDrawing, c: Calipers, colour: string, pxPerMm: number): EcgNode[] {
  if (c.a === null) return [];
  const row = d.rows[0];
  const r = HANDLE_PT / pxPerMm;
  const xa = xAt(row, c.a);
  const xb = c.b === null ? null : xAt(row, c.b);
  const out: EcgNode[] = [];
  if (xb !== null) out.push({ key: "span", tag: "rect", props: { x: Math.min(xa, xb), y: 0, width: Math.abs(xb - xa), height: d.height, fill: colour, fillOpacity: 0.08 } });
  for (const [end, x] of [["a", xa], ["b", xb]] as const) {
    if (x === null) continue;
    out.push({ key: `${end}line`, tag: "line", props: { x1: x, x2: x, y1: 0, y2: d.height, stroke: colour, strokeWidth: 1.5 / pxPerMm } });
    out.push({ key: `${end}handle`, tag: "circle", props: { cx: x, cy: r, r, fill: colour } });
  }
  return out;
}

/** Where the calipers' ends are on the paper, in mm, for the touch targets over the handles. */
export function caliperXs(d: EcgDrawing, c: Calipers): { a: number | null; b: number | null } {
  const row = d.rows[0];
  return { a: c.a === null ? null : xAt(row, c.a), b: c.b === null ? null : xAt(row, c.b) };
}

// Below 4 points a millimetre the small squares are too fine to count on, so
// a narrow screen scrolls sideways instead of shrinking; above 6 the paper is
// bigger than it needs to be (the website's EcgPaper uses the same bounds).
export const MIN_PT_PER_MM = 4;
export const MAX_PT_PER_MM = 6;

/** Points per millimetre for a box `width` points wide. */
export function ptPerMm(d: EcgDrawing, width: number): number {
  return Math.min(MAX_PT_PER_MM, Math.max(MIN_PT_PER_MM, width > 0 ? width / d.width : MIN_PT_PER_MM));
}
