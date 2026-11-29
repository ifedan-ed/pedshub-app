// The Listen player's seek bar: the section, not the piece (the website's
// `.listen-seek-range`). Held and dragged, the highlight moves to where the
// thumb is while the voice waits; let go, it plays from there. A screen
// reader hears "Position in this section, 1:23 / 4:56" and moves it 10 s at
// a time (the skip). In the web build the arrow keys do the same.
//
// No slider library: the app's own slider maths (widgets/sliderGeometry),
// with the gesture responder, as the widgets' RangeSlider.
import { useState } from "react";
import { PanResponder, Platform, StyleSheet, Text, View, type LayoutChangeEvent, type ViewStyle } from "react-native";

import { clock } from "@/lib/listen/readAlong";
import { makeStyles } from "@/lib/theme";
import { THUMB_INSET, THUMB_RADIUS, thumbFraction, travelFor, valueAtX } from "../widgets/sliderGeometry";
import { webOnly } from "../widgets/webOnly";

type WebKeyEvent = { key?: string; preventDefault?: () => void };

export function SeekBar({ time, total, label, onPreview, onCommit, onSkip }: {
  /** Seconds into the section, and its length. */
  time: number;
  total: number;
  /** copy.seek. */
  label: string;
  /** While held: where the thumb is, in seconds. */
  onPreview: (seconds: number) => void;
  /** Let go: play from here. */
  onCommit: (seconds: number) => void;
  /** A screen reader's or a key's step: ±10 s. */
  onSkip: (seconds: number) => void;
}) {
  const st = useStyles();
  const [width, setWidth] = useState(0);
  const max = Math.max(1, total);
  const frac = thumbFraction(Math.min(time, max), 0, max);
  const span = travelFor(width);

  const at = (x: number) => valueAtX(x, 0, 0, max, 0.1, width) ?? 0;
  // Made fresh each render, as the widgets' RangeSlider's: its handlers
  // read this render's props. The release plays from where the finger let go.
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // A sideways drag keeps the bar; the list under it does not take the swipe.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => onPreview(at(e.nativeEvent.locationX)),
    onPanResponderMove: (e) => onPreview(at(e.nativeEvent.locationX)),
    onPanResponderRelease: (e) => onCommit(at(e.nativeEvent.locationX)),
    onPanResponderTerminate: (e) => onCommit(at(e.nativeEvent.locationX)),
  });

  const valueText = `${clock(time)} / ${clock(total)}`;
  // In a browser: a tab stop that answers the arrow keys (±10 s).
  const keyboard: object = {
    tabIndex: 0,
    onKeyDown: (e: WebKeyEvent) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); onSkip(-10); }
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); onSkip(10); }
    },
  };

  return (
    <View style={st.row}>
      <Text style={st.time} accessibilityElementsHidden importantForAccessibility="no">{clock(time)}</Text>
      <View
        style={[st.track, webOnly(trackOnTheWeb)]}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(Math.min(time, max))}
        aria-valuetext={valueText}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onSkip(e.nativeEvent.actionName === "increment" ? 10 : -10)}
        testID="listen-seek"
        {...webOnly(keyboard)}
      >
        {/* Never the touch's target: a press is measured on the track itself. */}
        <View pointerEvents="none" style={st.line} />
        {width > 0 ? <View pointerEvents="none" style={[st.fill, { left: THUMB_INSET, width: frac * span }]} /> : null}
        {width > 0 ? <View pointerEvents="none" style={[st.thumb, { left: THUMB_INSET + frac * span }]} /> : null}
      </View>
      <Text style={st.time} accessibilityElementsHidden importantForAccessibility="no">{clock(total)}</Text>
    </View>
  );
}

const trackOnTheWeb = { cursor: "pointer", userSelect: "none", touchAction: "none" } as unknown as ViewStyle;

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  time: { color: colors.muted, fontSize: 12.5, fontVariant: ["tabular-nums"], minWidth: 36, textAlign: "center" },
  track: { flex: 1, height: 32, justifyContent: "center" },
  line: { height: 4, borderRadius: 2, marginHorizontal: THUMB_INSET, backgroundColor: colors.border },
  fill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: colors.primary },
  thumb: {
    position: "absolute", width: 2 * THUMB_RADIUS, height: 2 * THUMB_RADIUS, borderRadius: THUMB_RADIUS,
    backgroundColor: colors.primary, marginLeft: -THUMB_RADIUS, top: 6,
    ...(Platform.OS === "web" ? {} : { shadowColor: colors.shadow, shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }),
  },
}));
