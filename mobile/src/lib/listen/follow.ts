// Keeping what is being read in view (the website's useReadAlong.js
// `follow`, `band`, `bringIntoView`), as plain maths for the article screen
// and tests/listen-follow.test.cjs.
//
// The band is the part of the screen between the screen's head and the
// player: what is lit is kept inside it, brought to a quarter of the way
// down it when it leaves. Scrolling by hand (a finger on the list, or a
// Contents jump) stops that; while the lit text is out of the band the
// "Back to reading" chip shows. Following starts again by itself once the
// lit text is back in the band and RESUME_AFTER_MS has passed since the
// reader's last touch (A8), or at once with the chip or a tap on a sentence.

/** Following resumes by itself this long after the reader's last touch (A8). */
export const RESUME_AFTER_MS = 1500;
/** Where in the band the lit line is brought to: a quarter of the way down (A8). */
export const BAND_AIM = 0.25;
/** The band's smallest height, in points. */
export const BAND_MIN = 80;
/** While not following, how often the screen looks whether the lit text is back. */
export const CHECK_MS = 250;

export type Band = { top: number; bottom: number };

/** From under the screen's head (`listTop`, the list's top edge in the
 * window) to above the player (`dockTop`), at least BAND_MIN tall. */
export function band(listTop: number, dockTop: number): Band {
  const top = listTop + 8;
  return { top, bottom: Math.max(top + BAND_MIN, dockTop - 16) };
}

/** Where the lit line is, in the window: its block's top plus how far down
 * the block its first character is (by characters: the screen draws no
 * Range to measure). */
export function litLineY(blockY: number, blockHeight: number, fraction: number, lineHeight: number): number {
  const f = Math.max(0, Math.min(1, fraction || 0));
  return blockY + Math.max(0, Math.min(blockHeight - lineHeight, blockHeight * f));
}

export const inBand = (y: number, height: number, b: Band) => y >= b.top && y + height <= b.bottom;

/** How far to scroll so a line at `y` sits a quarter of the way down the band. */
export const scrollBy = (y: number, b: Band) => y - (b.top + (b.bottom - b.top) * BAND_AIM);

/** The reader's own scrolling and its timestamp; the chip's state follows. */
export function createFollow(now: () => number = Date.now) {
  let following = true;
  let touchedAt = 0;
  return {
    following: () => following,
    /** A finger on the list, a key, a Contents jump: the reader is moving. */
    touch() { following = false; touchedAt = now(); },
    /** The chip, a tap on a sentence, a new start: follow again at once. */
    resume() { following = true; touchedAt = 0; },
    /**
     * Given whether the lit text is in the band now: whether to scroll to it
     * (`bring`), and whether the chip shows.
     */
    decide(visible: boolean): { bring: boolean; chip: boolean } {
      if (!following && visible && now() - touchedAt > RESUME_AFTER_MS) following = true;
      if (following) return { bring: !visible, chip: false };
      return { bring: false, chip: !visible };
    },
  };
}

export type Follow = ReturnType<typeof createFollow>;

/** The one following there is: the article screen's, read by a wide table too (to bring the cell being said into its box). */
export const follow = createFollow();
