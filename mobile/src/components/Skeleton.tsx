// Placeholders in the shape of what is coming: grey blocks where a list's
// rows or a screen's tiles will be, shown while there is nothing saved on the
// phone yet and the server has not answered (a first start, or a screen
// never opened before). A screen is never blank and never says "nothing
// here" before it knows. They breathe gently (opacity 1 to 0.55 and back,
// 0.9 s each way), and stand still under Reduce Motion, and in the web
// build: there the native driver is not used, so the loop is a JavaScript
// frame callback 60 times a second (a phone runs it off the JS thread), and
// under the browser tests' fake clock a 40 s jump ran thousands of them,
// which held WebKit past its time limit (e2e/app/exam-offline-hand-in).
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Platform, StyleSheet, View, type ViewStyle } from "react-native";

import { Empty } from "@/components/ui";
import { gutter, makeStyles, useColors } from "@/lib/theme";

const PULSE_MS = 900;

function usePulse(): Animated.Value {
  const [v] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let live = true;
    if (Platform.OS === "web") return;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live || reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 0.55, duration: PULSE_MS, useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      ]));
      loop.start();
    }).catch(() => {});
    return () => { live = false; loop?.stop(); };
  }, [v]);
  return v;
}

/** One grey block. */
export function Bone({ style }: { style?: ViewStyle | ViewStyle[] }) {
  const colors = useColors();
  const opacity = usePulse();
  return <Animated.View style={[{ backgroundColor: colors.strong, borderRadius: 8, opacity }, style]} />;
}

/** A list's rows to come: `rows` cards with a title line and a shorter one. */
export function SkeletonList({ rows = 5, inset = true }: { rows?: number; inset?: boolean }) {
  const st = useStyles();
  return (
    <View style={[{ gap: 10, paddingTop: 6 }, inset && { paddingHorizontal: gutter }]} accessibilityLabel="Loading" accessible testID="skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={st.row}>
          <Bone style={st.icon} />
          <View style={{ flex: 1, gap: 8 }}>
            <Bone style={{ height: 14, width: `${78 - (i % 3) * 14}%` }} />
            <Bone style={{ height: 11, width: "40%" }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  icon: { width: 36, height: 36, borderRadius: 10 },
}));

/** What a list shows while it has no data yet: the placeholders while it is
 * being fetched, or, offline with nothing saved on the phone (the query
 * paused), that it is offline: placeholders there would wait for good, and
 * "nothing here" would be untrue. */
export function Waiting({ query, rows, inset }: { query: { fetchStatus: string }; rows?: number; inset?: boolean }) {
  if (query.fetchStatus === "paused") return <Empty title="You’re offline" />;
  return <SkeletonList rows={rows} inset={inset} />;
}
