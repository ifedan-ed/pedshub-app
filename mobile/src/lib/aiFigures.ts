// Dr Ike's figures (pedshub-go internal/tutor, draw_figure): drawn by the
// server, kept with the answer, and sent with each AI message as `figures`,
// each by link (pedshub-go docs/ai-mode.md "Figures"): its title, alt text,
// size and signed links to its PNGs, never the pictures themselves. A thread
// with six figures used to carry them all inline, 2.5 MB, and its text
// waited for them; now the text comes at once and each picture is loaded
// when it comes on screen (lib/onScreen.ts), then kept by expo-image's disk
// cache. The app asks for links only (X-Figure-Links, lib/api.ts).
//
// The app shows every figure as the PNG the server made of it (resvg for an
// SVG figure, a browser screenshot for an HTML or Mermaid one), never the
// SVG: react-native-svg draws only part of SVG, and differently on iOS and
// Android, so a PNG is the one picture that is the same on every phone.
// Light or dark by the phone's colour scheme (the server makes both).
import { absolute } from "./videoTarget";

/** A figure as the API sends it (pedshub-go aifigures.Sent). */
export type AiFigure = {
  /** Its content hash: the same figure, the same key. */
  key?: string;
  type?: string;
  title?: string;
  alt?: string;
  width?: number;
  height?: number;
  /** "svg" (also has SVG links, unused here) or "png" (HTML, Mermaid). */
  form?: "svg" | "png" | string;
  /** Signed links to its PNGs, 1000 px wide, light and dark. */
  png_url?: string;
  png_dark_url?: string;
};

/** What the app shows of one figure. */
export type ShownFigure = {
  key: string;
  title: string;
  alt: string;
  /** width over height */
  aspect: number;
  /** Whole addresses of its PNGs. */
  light: string;
  dark: string;
};

// A figure without a usable shape is drawn in this one until it loads.
const FALLBACK_SHAPE = 4 / 3;

/** Only the server's own figure links: a figure names nothing else. */
const FIGURE_LINK = /^\/api\/v1\/ai\/figures\/[0-9a-f]{32}\.png\?/;

const link = (url: unknown, server: string) =>
  typeof url === "string" && FIGURE_LINK.test(url) ? absolute(url, server) : "";

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The figures of a message that can be shown: those with a PNG link, in
 * the order drawn (the server keeps at most two), their links made whole
 * against `server`. A message from before figures (no `figures`), or
 * anything that is not a list, has none. */
export function shownFigures(raw: unknown, server: string): ShownFigure[] {
  if (!Array.isArray(raw)) return [];
  const out: ShownFigure[] = [];
  raw.forEach((f: AiFigure | null, i) => {
    if (!f || typeof f !== "object") return;
    const light = link(f.png_url, server);
    const dark = link(f.png_dark_url, server) || light;
    if (!light) return;
    const title = typeof f.title === "string" ? f.title.trim() : "";
    const alt = typeof f.alt === "string" && f.alt.trim() ? f.alt.trim() : title || "Figure";
    out.push({
      key: typeof f.key === "string" && f.key ? f.key : `${i}:${f.type || "figure"}:${title}`,
      title,
      alt,
      aspect: positive(f.width) && positive(f.height) ? f.width / f.height : FALLBACK_SHAPE,
      light,
      dark,
    });
  });
  return out;
}

/** The PNG for the colour scheme the phone is in. */
export const figureSource = (f: ShownFigure, scheme: string | null | undefined) => (scheme === "dark" ? f.dark : f.light);
