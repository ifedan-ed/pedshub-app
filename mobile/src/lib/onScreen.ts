// Whether a view is on screen (or about to be), for loading a picture only
// when the reader comes to it: AI Mode's figures (components/AiFigures.tsx),
// as the website's <img loading="lazy">. A ScrollView lays out every child
// at once, so without this a thread's every figure would be fetched on
// opening it.
//
// The screen that scrolls tells `scrolled()` as it scrolls (ai.tsx); each
// view not yet seen measures itself then, and once seen stops listening:
// a picture loaded stays loaded (expo-image keeps it).
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Dimensions, type View } from "react-native";

import { nearScreen } from "./nearScreen";

const listeners = new Set<() => void>();

/** The scrolling screen moved: views waiting to be seen look again. */
export function scrolled() {
  listeners.forEach((look) => look());
}

/** Whether the view in `ref` has come near the screen (true for good once
 * it has), and a look to give the view's onLayout: a figure already on the
 * screen when the thread opens is found once laid out, with no scroll. */
export function useOnScreen(ref: RefObject<View | null>): [boolean, () => void] {
  const [seen, setSeen] = useState(false);
  const done = useRef(false);
  const look = useCallback(() => {
    if (done.current) return;
    ref.current?.measureInWindow((_x, y, _w, h) => {
      if (done.current || !nearScreen(y, h, Dimensions.get("window").height)) return;
      done.current = true;
      setSeen(true);
    });
  }, [ref]);
  useEffect(() => {
    if (seen) return undefined;
    listeners.add(look);
    return () => { listeners.delete(look); };
  }, [look, seen]);
  return [seen, look];
}
