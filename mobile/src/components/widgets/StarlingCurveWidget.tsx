// The Frank–Starling curve of a failing heart, and a point to drag along it —
// ported from the website's StarlingCurveWidget (StarlingCurveWidget.jsx,
// since deleted) onto react-native-svg and the core gesture responder system
// (the same plot-drag responder AreaFunctionWidget uses). Written for the
// Congestive Heart Failure article: a weak heart can only reach the output the
// body needs at rest by filling to a higher pressure, that pressure may flood
// the lungs, and treatment either moves the point left along the curve (a
// diuretic) or lifts the curve (an inotrope, afterload reduction).
//
// HEARTS, cardiacIndex, pressureForNeed, status and STATUS_TEXT are this
// widget's own maths (./starlingCurveMath), ported by hand because, like
// on the website, there is no shared model file behind it —
// tests/widgets-starling-curve.test.cjs lifts the real functions out of
// the website's .jsx source to prove the two agree.
//
// Placed as `![caption](/widgets/starling-curve)` (see ./index).
import { useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import {
  cardiacIndex, CI_MAX_AXIS, CONGESTION_AT, HEARTS, P_MAX, pressureForNeed, RESTING_NEED, status, STATUS_TEXT,
} from "./starlingCurveMath";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { dragAndScroll, plotDragOnTheWeb, webOnly, webPreset, webPresetGroup } from "./webOnly";

export function StarlingCurveWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [heartIndex, setHeartIndex] = useState(1);
  const [P, setP] = useState(12);
  const [width, onLayout] = useWidgetWidth();

  const heart = HEARTS[heartIndex];
  const ci = cardiacIndex(heart, P);
  const need = pressureForNeed(heart);
  const state = status(heart, P);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 230 : 290;
  const pad = { l: narrow ? 38 : 46, r: 12, t: 14, b: 36 };
  const x = (p: number) => pad.l + (p / P_MAX) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / CI_MAX_AXIS) * (H - pad.t - pad.b);
  const line = (h: typeof heart) =>
    Array.from({ length: 121 }, (_, i) => {
      const p = (P_MAX * i) / 120;
      return `${x(p).toFixed(1)},${y(cardiacIndex(h, p)).toFixed(1)}`;
    }).join(" ");

  const dragTo = (locationX: number) => {
    const p = ((locationX - pad.l) / (W - pad.l - pad.r)) * P_MAX;
    setP(Math.min(P_MAX, Math.max(2, Math.round(p))));
  };
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const yTicks = [0, 1, 2, 3, 4, 5, 6, 7];
  const xTicks = [0, 5, 10, 15, 20, 25, 30];

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Frank–Starling curve"}>
      <Text style={st.title}>Frank–Starling curve</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Heart" {...webPresetGroup}>
        {HEARTS.map((h, i) => (
          <Pressable
            key={h.name}
            onPress={() => setHeartIndex(i)}
            style={[st.preset, i === heartIndex && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: i === heartIndex }}
            {...webPreset(i === heartIndex)}
          >
            <Text style={[st.presetText, i === heartIndex && st.presetTextOn]}>{h.name}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.controls}>
        <RangeSlider label="Filling pressure" value={P} min={2} max={P_MAX} step={1} valueLabel={`${P} mm Hg`} onChange={(v) => setP(Math.round(v))} />
      </View>

      <View style={[st.plotWrap, webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel="Cardiac index against left ventricular filling pressure">
          <Rect x={x(CONGESTION_AT)} y={pad.t} width={x(P_MAX) - x(CONGESTION_AT)} height={H - pad.b - pad.t} fill={alpha(colors.accent, 0.13)} />
          <SvgText x={x((CONGESTION_AT + P_MAX) / 2)} y={H - pad.b - 8} textAnchor="middle" fontSize={12} fill={colors.accent}>
            lungs congest
          </SvgText>
          {yTicks.map((v) => (
            <G key={`y${v}`}>
              <Line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={pad.l - 5} y={y(v) + 4} textAnchor="end" fontSize={12} fill={colors.muted}>{v}</SvgText>
            </G>
          ))}
          {xTicks.map((p) => (
            <SvgText key={`x${p}`} x={x(p)} y={H - pad.b + 15} textAnchor="middle" fontSize={12} fill={colors.muted}>{p}</SvgText>
          ))}
          <SvgText x={(pad.l + W - pad.r) / 2} y={H - 3} textAnchor="middle" fontSize={12} fill={colors.muted}>
            {narrow ? "Filling pressure (mm Hg)" : "Left ventricular filling pressure (mm Hg)"}
          </SvgText>
          <SvgText x={11} y={(H - pad.b + pad.t) / 2} textAnchor="middle" fontSize={12} fill={colors.muted}
            transform={`rotate(-90 11 ${(H - pad.b + pad.t) / 2})`}>
            Cardiac index (L/min/m²)
          </SvgText>
          <Line x1={pad.l} x2={W - pad.r} y1={y(RESTING_NEED)} y2={y(RESTING_NEED)} stroke={colors.primary} strokeWidth={1} strokeDasharray="4 4" opacity={0.8} />
          <SvgText x={pad.l + 4} y={y(RESTING_NEED) - 5} fontSize={12} fill={colors.primary}>resting need</SvgText>
          {heartIndex !== 0 && <Polyline points={line(HEARTS[0])} fill="none" stroke={colors.muted} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.7} />}
          {heartIndex !== 0 && (
            <SvgText x={x(P_MAX) - 4} y={y(cardiacIndex(HEARTS[0], P_MAX)) - 6} textAnchor="end" fontSize={12} fill={colors.muted}>normal</SvgText>
          )}
          <Polyline points={line(heart)} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
          <Line x1={x(P)} x2={x(P)} y1={y(ci)} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Line x1={pad.l} x2={x(P)} y1={y(ci)} y2={y(ci)} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Circle cx={x(P)} cy={y(ci)} r={7} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
        </Svg>
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={st.read}>Filling pressure {P} mm Hg</Text>
        <Text style={[st.read, st.readOut]}>Cardiac index {ci.toFixed(2)} L/min/m²</Text>
        <Text style={st.read}>
          Pressure the heart needs to meet resting need: {need === null ? "never — the curve stays below the resting need" : `${need.toFixed(1)} mm Hg`}
        </Text>
        <Text style={[st.read, state !== "met" && st.flag]}>{STATUS_TEXT[state]}</Text>
      </View>

      <Text style={st.note}>
        Drag along the curve or use the slider. A diuretic moves the point left along the curve: on the flat
        part it lowers the filling pressure and costs little output. An inotrope or afterload reduction lifts
        the curve, so the same output comes at a lower filling pressure. Curves and thresholds are schematic.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  widget: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card, padding: 14, gap: 10 },
  title: { ...widgetType.title, color: colors.text },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: { paddingHorizontal: 10, paddingVertical: 6, minHeight: 32, borderRadius: 999, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  presetOn: { borderColor: colors.primary },
  presetText: { ...widgetType.choice, color: colors.text },
  presetTextOn: { color: colors.primary, fontWeight: "600" },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  plotWrap: { width: "100%" },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
