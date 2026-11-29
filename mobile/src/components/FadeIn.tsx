// Something new on the screen while an AI Mode answer is written (a block of
// the answer, a table row) fades in over FADE_MS rather than snapping in. It
// fades once, when it mounts: what is already on the screen is never faded
// again, which is why the answer's blocks and a table's rows are keyed by
// their place (src/app/(app)/ai.tsx, Markdown.tsx). Under reduced motion
// (lib/listen/motion) it simply appears.
import { useEffect, useState, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";

import { reduceMotion } from "@/lib/listen/motion";

export const FADE_MS = 150;

/** `fade`: read when it mounts (false for what was on the screen from the start). */
export function FadeIn({ fade, style, children }: { fade: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [animate] = useState(() => fade && !reduceMotion());
  const [opacity] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return undefined;
    const run = Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [animate, opacity]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}
