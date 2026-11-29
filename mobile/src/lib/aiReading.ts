// How AI Mode's screen (src/app/(app)/ai.tsx) is read while an answer is
// written, as the website's (frontend/src/pages/AiModePage.jsx).
//
// the owner, 2026-11-10: the screen "pushes you down to the image and starts
// writing above it, so you scroll up to start reading". It followed the end
// of the answer, so a picture arriving under the words pulled the screen
// down to it, and the words were then written above where he was looking.
// Now the screen moves once, by itself, when a question is sent: the
// question to the top. The answer grows downward under it, figures and
// pictures arrive in their places, and the reader scrolls when they choose.

//: Room kept under the last answer beyond what puts its question at the
//: top (`tailRoom`), so the screen is never at its very end while the
//: answer grows (where the end moving would move it).
export const TAIL_SLACK = 48;

//: A library picture named the way a search lists it to Dr Ike
//: ([[picture:ID]]). The picture he shows is drawn under the answer; the
//: name, when he also writes it into the text, is removed, never shown raw.
const PICTURE = /[ \t]*\[\[picture:\d+\]\]/g;

export function stripPictureMarkers(text: string): string {
  return String(text || "").replace(PICTURE, "");
}

/**
 * The room kept under the last answer: enough that its question can sit at
 * the top of the screen however short the answer is, shrinking by exactly
 * what the answer grows (so the content's height, and the reader's place,
 * hold still). `view` is the screen's height, `question` where the last
 * question starts, `end` where the thread's content ends (without this room).
 */
export function tailRoom(view: number, question: number | null, end: number): number {
  if (!(view > 0) || question == null || !(end >= question)) return 0;
  return Math.max(0, Math.ceil(view - (end - question)) + TAIL_SLACK);
}
