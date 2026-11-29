// AI Mode's answer as it streams in, revealed at a steady pace
// (lib/steadyReveal: a whole word at a time on animation frames, faster the
// more is waiting, about a quarter of a second behind the stream; idle once
// caught up). The website does the same (frontend/src/hooks/useSteadyText.js).
//
// The screen gets the text every LIVE_MS (ai.tsx), in lumps as the network
// brings it; this reveals it steadily. A draw of the growing block costs a
// slow phone a good part of a frame, so the screen is drawn again at most
// every COMMIT_MS however fast the reveal runs.
import { useEffect, useRef, useState } from "react";

import { createSteadyReveal } from "./steadyReveal";

export const COMMIT_MS = 32;

/** The part of `text` to show now while `live`; all of it once not. What is
 * there when it goes live shows at once (an answer opened mid-stream). */
export function useSteadyText(text: string, live: boolean): string {
  const [shown, setShown] = useState(text.length);
  const reveal = useRef<ReturnType<typeof createSteadyReveal> | null>(null);
  useEffect(() => {
    if (!live) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending = 0;
    let committedAt = 0;
    const commit = () => { timer = null; committedAt = Date.now(); setShown(pending); };
    const r = createSteadyReveal((part: string) => {
      pending = part.length;
      if (!timer) timer = setTimeout(commit, Math.max(0, COMMIT_MS - (Date.now() - committedAt)));
    }, { initial: text });
    reveal.current = r;
    return () => { r.stop(); reveal.current = null; if (timer) clearTimeout(timer); };
    // Made once per live answer; what arrives goes to update below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  useEffect(() => { reveal.current?.update(text); }, [text, live]);
  return live ? text.slice(0, Math.min(shown, text.length)) : text;
}
