// Buffer capacity as a derivative — ported from the website's
// BufferCapacityWidget (BufferCapacityWidget.jsx, since deleted) onto
// react-native-svg. Henderson–Hasselbalch gives the fraction of a buffer in
// its base form at any pH (the titration curve); its slope, times the total
// concentration C, is the buffer capacity β — how much strong base it takes to
// move the pH by one unit. β peaks where the titration curve is steepest, at
// pH = pKa.
//
// Placed as `![caption](/widgets/buffer-capacity)` (see ./index).
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { fmt, linspace } from "@/shared/widgets/plotHelpers";
import { alpha as tint, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";
import { BUFFER_PRESETS, bufferCapacity, fractionBase, maxBufferCapacity, PH_RANGE } from "./bufferCapacityMath";

export function BufferCapacityWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [pKa, setPKa] = useState(6.1);
  const [C, setC] = useState(25);
  const [pH, setPH] = useState(7.4);
  const [width, onLayout] = useWidgetWidth();

  const alpha = fractionBase(pH, pKa);
  const beta = bufferCapacity(pH, pKa, C);
  const betaMax = maxBufferCapacity(C);
  const share = beta / betaMax;
  const inRange = Math.abs(pH - pKa) <= 1;

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 170 : 200;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 12, b: 30 };
  const [xMin, xMax] = PH_RANGE;
  const x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const yA = (v: number) => H - pad.b - v * (H - pad.t - pad.b);
  const bTop = betaMax * 1.15;
  const yB = (v: number) => H - pad.b - (v / bTop) * (H - pad.t - pad.b);
  const xs = linspace(xMin, xMax, 241);
  const alphaPts = xs.map((u) => `${x(u).toFixed(1)},${yA(fractionBase(u, pKa)).toFixed(1)}`).join(" ");
  const betaPts = xs.map((u) => `${x(u).toFixed(1)},${yB(bufferCapacity(u, pKa, C)).toFixed(1)}`).join(" ");
  const bandLo = Math.max(xMin, pKa - 1);
  const bandHi = Math.min(xMax, pKa + 1);
  // Both plots mark the same pKa ± 1 band, over the full plot height each
  // draws — one <Rect> element, placed in both SVGs below.
  const band = <Rect x={x(bandLo)} width={x(bandHi) - x(bandLo)} y={pad.t} height={H - pad.b - pad.t} fill={tint(colors.teal, 0.12)} />;

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Buffer capacity: the slope of the titration curve"}>
      <Text style={st.title}>Buffer capacity: the slope of the titration curve</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Buffer" {...webPresetGroup}>
        {BUFFER_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => setPKa(p.pKa)}
            style={[st.preset, Math.abs(p.pKa - pKa) < 1e-9 && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: Math.abs(p.pKa - pKa) < 1e-9 }}
            {...webPreset(Math.abs(p.pKa - pKa) < 1e-9)}
          >
            <Text style={[st.presetText, Math.abs(p.pKa - pKa) < 1e-9 && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.controls}>
        <RangeSlider label="pKa" value={pKa} min={3} max={10} step={0.01} valueLabel={fmt(pKa, 2)} onChange={setPKa} />
        <RangeSlider label="Total buffer C" name="Total buffer concentration, mmol per L" value={C} min={1} max={50} step={1} valueLabel={`${C} mmol/L`} onChange={setC} />
        <RangeSlider label="pH" value={pH} min={xMin} max={xMax} step={0.01} valueLabel={fmt(pH, 2)} onChange={setPH} />
      </View>

      <Text style={st.plotLabel}>Titration curve: fraction in the base form, α</Text>
      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })} accessibilityLabel={`Titration curve with pKa ${fmt(pKa, 2)}`}>
          {band}
          <PlotAxes xDomain={PH_RANGE} yDomain={[0, 1]} x={x} y={yA} W={W} H={H} pad={pad} xCount={5} yCount={2} />
          <Polyline points={alphaPts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />
          <Line x1={x(pKa)} x2={x(pKa)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Line x1={x(pH)} x2={x(pH)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Circle cx={x(pH)} cy={yA(alpha)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
        </Svg>
      </View>

      <Text style={st.plotLabel}>Its slope × C: buffer capacity β (mmol/L per pH unit)</Text>
      <View style={st.plotWrap}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })} accessibilityLabel={`Buffer capacity, peaking at pH ${fmt(pKa, 2)}`}>
          {band}
          <PlotAxes xDomain={PH_RANGE} yDomain={[0, bTop]} x={x} y={yB} W={W} H={H} pad={pad} xCount={5} yCount={3} />
          <Polyline points={betaPts} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
          <Line x1={pad.l} x2={W - pad.r} y1={yB(betaMax)} y2={yB(betaMax)} stroke={colors.teal} strokeWidth={1.2} strokeDasharray="5 4" />
          <SvgText x={W - pad.r - 4} y={yB(betaMax) - 4} textAnchor="end" fontSize={12} fontWeight="600" fill={colors.teal}>β max = 0.576·C</SvgText>
          <Line x1={x(pH)} x2={x(pH)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Circle cx={x(pH)} cy={yB(beta)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label="α, the titration curve" />
        <LegendKey color={colors.accent} label="β = C·dα/dpH" />
        <LegendKey color={tint(colors.teal, 0.18)} label="pKa ± 1" />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={[st.read, st.readIn]}>At pH {fmt(pH, 2)}: base : acid = {fmt(10 ** (pH - pKa), 2)} : 1, α = {fmt(alpha, 3)}</Text>
        <Text style={[st.read, st.readOut]}>β = 2.303·C·α(1 − α) = {fmt(beta, 2)} mmol/L per pH</Text>
        <Text style={st.read}>β max (at pH = pKa) = 0.576 × C = {fmt(betaMax, 2)}</Text>
        <Text style={[st.read, !inRange && st.flag]}>
          β here is {fmt(100 * share, 1)}% of its maximum{inRange ? " — inside pKa ± 1, the useful range" : " — outside pKa ± 1, a weak buffer here"}
        </Text>
      </View>

      <Text style={st.note}>
        A buffer resists pH change most where the titration curve is steepest, at pH = pKa, and hardly at all
        two units away. Try bicarbonate at 7.4: as a closed system it is working at under a fifth of its
        capacity; it matters in the body because breathing adjusts CO₂.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

function LegendKey({ color, label }: { color: string; label: string }) {
  const st = useStyles();
  return (
    <View style={st.legendItem}>
      <View style={[st.legendSwatch, { backgroundColor: color }]} />
      <Text style={st.legendLabel}>{label}</Text>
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
  plotLabel: { ...widgetType.legend, color: colors.muted },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: tint(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
