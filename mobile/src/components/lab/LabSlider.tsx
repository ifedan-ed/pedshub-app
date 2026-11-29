// A model input's slider: its label, its value and unit, and a track with a
// 44-point touch area. The geometry is the article widgets' own
// (widgets/sliderGeometry: where the thumb sits, what a press on the thumb
// keeps), with React Native's responder system and no native slider, so it
// ships over the air. The widgets' RangeSlider has a 28-point track, too
// small a target for the lab's main control.
import { useState } from "react";
import { PanResponder, Platform, StyleSheet, Text, View } from "react-native";
import type { LayoutChangeEvent, ViewStyle } from "react-native";

import { makeStyles } from "@/lib/theme";
import { grabOffset, THUMB_INSET, THUMB_RADIUS, thumbFraction, travelFor, valueAtX } from "@/components/widgets/sliderGeometry";
import { dragAndScroll, webOnly } from "@/components/widgets/webOnly";

export function LabSlider({ label, value, min, max, step, valueText, onChange, testID }: {
  label: string; value: number; min: number; max: number; step: number;
  /** The value as it reads beside the label, with its unit. */
  valueText: string;
  onChange: (v: number) => void;
  testID?: string;
}) {
  const st = useStyles();
  const [width, setWidth] = useState(0);
  // How far from the thumb's centre the finger took hold (0 on the bare track).
  const [grab, setGrab] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const setFromX = (x: number, held: number) => {
    const next = valueAtX(x, held, min, max, step, width, Platform.OS === "web");
    // Only a real change reaches the model: a finger resting on the thumb redraws nothing.
    if (next !== null && next !== value) onChange(next);
  };
  // Made fresh each render, as RangeSlider's is, so it reads this render's value.
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => {
      const x = e.nativeEvent.locationX;
      const held = grabOffset(x, value, min, max, width);
      setGrab(held);
      setFromX(x, held);
    },
    onPanResponderMove: (e) => setFromX(e.nativeEvent.locationX, grab),
  });
  const frac = thumbFraction(value, min, max);
  const span = travelFor(width);
  return (
    <View style={[st.control, webOnly(noSelect)]}>
      <View style={st.head}>
        <Text style={st.label}>{label}</Text>
        <Text style={st.value}>{valueText}</Text>
      </View>
      <View style={st.track} onLayout={onLayout} {...responder.panHandlers} testID={testID}
        accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: valueText }}>
        {/* The parts never take the touch: locationX must stay the track's own. */}
        <View style={st.line} pointerEvents="none" />
        {width > 0 ? <View style={[st.fill, { left: THUMB_INSET, width: frac * span }]} pointerEvents="none" /> : null}
        {width > 0 ? <View style={[st.thumb, { left: THUMB_INSET + frac * span }]} pointerEvents="none" /> : null}
      </View>
    </View>
  );
}

// Web only: a mouse drag along the track must not select the words above it.
const noSelect = { userSelect: "none" } as unknown as ViewStyle;

const useStyles = makeStyles((colors) => StyleSheet.create({
  control: { gap: 0 },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  label: { flex: 1, color: colors.muted, fontSize: 14, fontWeight: "600" },
  value: { color: colors.text, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 44, justifyContent: "center" },
  line: { height: 4, borderRadius: 2, marginHorizontal: THUMB_INSET, backgroundColor: colors.border },
  fill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: colors.primary },
  thumb: { position: "absolute", width: 2 * THUMB_RADIUS, height: 2 * THUMB_RADIUS, borderRadius: THUMB_RADIUS, marginLeft: -THUMB_RADIUS, top: 12, backgroundColor: colors.primary },
}));
