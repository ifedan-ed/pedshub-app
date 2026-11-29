// Find e — ported from the website's FindEWidget (frontend/src/components/
// widgets/FindEWidget.jsx) onto react-native-svg: every exponential bˣ
// passes through (0, 1), but only one leaves it at slope exactly 1. The
// reader slides b and reads the slope at 0 two ways — a difference quotient
// (bʰ − 1)/h, and ln b — and tunes b until the slope is 1. It happens at
// b ≈ 2.718: that number is e.
//
// Placed as `![caption](/widgets/find-e)` (see ./index). The website draws
// this same component (on react-native-web); what only a browser reads goes
// through ./webOnly, so the phone is unchanged.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ViewStyle } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect } from "react-native-svg";

import { fmt, linspace, polylines, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { slopeAtZero, X_RANGE } from "./findEMath";
import { webOnly, webPreset } from "./webOnly";

export function FindEWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [b, setB] = useState(2);
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("few");

  const quotient = slopeAtZero(b);
  const lnb = Math.log(b);
  const found = Math.abs(lnb - 1) < 0.001;

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 230 : 280;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 14, b: 32 };
  const [xMin, xMax] = X_RANGE;
  const yLo = -1;
  const yHi = 8;
  const x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);
  const curve = polylines(linspace(xMin, xMax, 201).map((u) => [u, b ** u]), x, y, yLo, yHi);
  const eCurve = polylines(linspace(xMin, xMax, 201).map((u) => [u, Math.exp(u)]), x, y, yLo, yHi);
  const tangent = { x1: x(xMin), y1: y(1 + lnb * xMin), x2: x(xMax), y2: y(1 + lnb * xMax) };
  const unit = { x1: x(xMin), y1: y(1 + xMin), x2: x(xMax), y2: y(1 + xMax) };

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Find e: the base whose slope at 0 is 1"}>
      <Text style={st.title}>Find e: which bˣ leaves (0, 1) at slope 1?</Text>

      <View style={st.controls}>
        <RangeSlider label="Base b" value={b} min={1.5} max={4} step={0.001} valueLabel={fmt(b, 3)} onChange={setB} />
      </View>

      <View style={st.presets}>
        {/* In a browser, as on the site's own widget: b = 2 and b = 3 are
            plain buttons, "Snap to e" a toggle that says when b is e. */}
        <Pressable onPress={() => setB(2)} style={st.preset} {...webButton}><Text style={st.presetText}>b = 2</Text></Pressable>
        <Pressable onPress={() => setB(3)} style={st.preset} {...webButton}><Text style={st.presetText}>b = 3</Text></Pressable>
        <Pressable onPress={() => setB(Math.E)} style={[st.preset, found && st.presetOn]} accessibilityState={{ selected: found }} {...webPreset(found)}>
          <Text style={[st.presetText, found && st.presetTextOn]}>Snap to e</Text>
        </Pressable>
      </View>

      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={`${fmt(b, 3)} to the x, with its tangent at x = 0 of slope ${fmt(lnb, 3)}`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={X_RANGE} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad} xCount={4} yCount={narrow ? 4 : 5} />
          <G clipPath={`url(#${clipId})`}>
            {eCurve.map((pts, i) => <Polyline key={`e${i}`} points={pts} fill="none" stroke={colors.muted} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.7} />)}
            <Line x1={unit.x1} y1={unit.y1} x2={unit.x2} y2={unit.y2} stroke={colors.muted} strokeWidth={1.5} strokeDasharray="4 3" />
            <Line x1={tangent.x1} y1={tangent.y1} x2={tangent.x2} y2={tangent.y2} stroke={colors.text} strokeWidth={1.6} />
            {curve.map((pts, i) => <Polyline key={i} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
            <Circle cx={x(0)} cy={y(1)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
          </G>
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label={`y = ${fmt(b, 3)}ˣ`} />
        <LegendKey color={colors.text} label="its tangent at 0" />
        <LegendKey color={colors.muted} label="slope 1: y = 1 + x" dash={[4, 3]} />
        <LegendKey color={colors.muted} label="eˣ" dash={[5, 4]} />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={[st.read, st.readIn]}>Slope at 0 by difference quotient (bʰ − 1)/h, h = 0.0001: {fmt(quotient, 4)}</Text>
        <Text style={st.read}>Slope at 0 = ln b = {fmt(lnb, 4)}</Text>
        <Text style={[st.read, found && [st.flag, st.readOut]]}>
          {found ? `b ≈ ${fmt(b, 3)}: this is e — the slope at 0 is 1, and eˣ is its own derivative`
            : lnb < 1 ? "Slope below 1: make b bigger" : "Slope above 1: make b smaller"}
        </Text>
      </View>

      <Text style={st.note}>
        The derivative of bˣ is bˣ × (its slope at 0), because bˣ⁺ʰ = bˣ·bʰ. So one base makes the derivative
        exactly bˣ itself: the base whose slope at 0 is 1. Slide b until the tangent lies on the dashed line.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

const webButton = webOnly({ role: "button" as const });

// In a browser a dashed line's key is dashed, as on the site's own widget
// (its .aw-key-unit and .aw-key-ref): on and off in px. The phone's keys
// stay solid, as before.
function LegendKey({ color, label, dash }: { color: string; label: string; dash?: [number, number] }) {
  const st = useStyles();
  const dashed = dash
    ? webOnly({
      backgroundColor: "transparent",
      height: 2,
      backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 ${dash[0]}px, transparent ${dash[0]}px ${dash[0] + dash[1]}px)`,
    } as unknown as ViewStyle)
    : null;
  return (
    <View style={st.legendItem}>
      <View style={[st.legendSwatch, { backgroundColor: color }, dashed]} />
      <Text style={st.legendLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  widget: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card, padding: 14, gap: 10 },
  title: { ...widgetType.title, color: colors.text },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: { paddingHorizontal: 10, paddingVertical: 6, minHeight: 32, borderRadius: 999, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  presetOn: { borderColor: colors.primary },
  presetText: { ...widgetType.choice, color: colors.text },
  presetTextOn: { color: colors.primary, fontWeight: "600" },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
