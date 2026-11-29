// A picture's shape (its width over its height), known before it loads, so
// its box is the picture's size from the first frame it is drawn and nothing
// moves when the picture arrives.
//
// A long article is drawn a piece at a time, and a piece far enough off the
// screen is let go and drawn again when the reader scrolls back to it. A
// picture's box used to start at 3:2 each time and take the picture's shape
// only once it had loaded, so the text jumped on the way back up. Two things
// are known sooner:
//
//  - the server's sizes: an article sends `figure_dims`, {path: {width,
//    height}} for every figure filed against it (backend/app/routers/
//    articles.py), as the website reads them (RichText's figureDims);
//  - the shape a picture had when it loaded, kept for the session.
//
// Both are kept by the path the server stores the picture under
// ("media/x.png", lib/api's bareUploadPath), however the text writes it.
//
// A video clip's shape comes from the server alone (clipShape): the app has
// no player, so a clip is never loaded or measured here.
import { bareUploadPath } from "./api";

export type PictureSizes = Record<string, { width?: number | null; height?: number | null } | null | undefined>;

// What a picture was when it loaded on this phone, and what the server says.
// The first wins: it is the picture itself, should the two ever differ.
const loaded = new Map<string, number>();
const stated = new Map<string, number>();

const keyOf = (path?: string | null) => bareUploadPath(path);

/** width ÷ height, or undefined unless both are positive numbers. */
export function shapeOf(width?: number | null, height?: number | null): number | undefined {
  const w = Number(width);
  const h = Number(height);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? w / h : undefined;
}

/** The sizes the server sent with a text (an article's `figure_dims`). */
export function learnPictureSizes(sizes?: PictureSizes | null): void {
  for (const [path, size] of Object.entries(sizes || {})) {
    const shape = shapeOf(size?.width, size?.height);
    if (shape && path) stated.set(keyOf(path), shape);
  }
}

/** A picture's size as it loaded. */
export function rememberPictureShape(path: string | null | undefined, width?: number | null, height?: number | null): void {
  const shape = shapeOf(width, height);
  if (shape && path) loaded.set(keyOf(path), shape);
}

/** What is known of a picture's shape before it loads: as it loaded earlier
 * in this session, or as the server says; undefined when neither knows. */
export function knownPictureShape(path?: string | null): number | undefined {
  if (!path) return undefined;
  const key = keyOf(path);
  return loaded.get(key) ?? stated.get(key);
}

/** A clip's box when nothing says its shape: 16:9, a video's usual. Every
 * clip the server stores has its size (measured from its header), so this is
 * only for one sent without it. */
export const UNKNOWN_CLIP_SHAPE = 16 / 9;

/** The shape of a clip's box, as Picture.tsx's ClipBox draws it: what the
 * server said (an article's `figure_dims`), else the size sent with the clip
 * itself (`given`, width ÷ height: a collection's or the viewer's figure),
 * else UNKNOWN_CLIP_SHAPE. The same order a picture's box takes. */
export function clipShape(path?: string | null, given?: number | null): number {
  const sent = given && Number.isFinite(given) && given > 0 ? given : undefined;
  return knownPictureShape(path) ?? sent ?? UNKNOWN_CLIP_SHAPE;
}

/** Forgets every shape (for tests). */
export function forgetPictureShapes(): void {
  loaded.clear();
  stated.clear();
}
