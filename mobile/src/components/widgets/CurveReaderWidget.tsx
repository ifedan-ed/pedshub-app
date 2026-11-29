// "Read the curve": one exponential, and a point a reader can drag along it —
// ported from the website's CurveReaderWidget (CurveReaderWidget.jsx, since
// deleted) onto react-native-svg and the core gesture responder system (the
// same plot-drag responder AreaFunctionWidget uses).
//
// the owner's questions about the time constant were about reading this one
// curve — why 63% every time, what τ means, how fast the gas is moving at
// a given moment — so the widget answers exactly those: the volume and
// share at any time, the flow there (the slope of the curve, gap ÷ τ), and
// the dashed line the starting flow would follow if it never slowed, which
// reaches the final volume at exactly one τ.
//
// curveAt, CURVE_PRESETS, SLIDERS, SPAN_TAU, round and tickLabel are this
// widget's own maths (./curveReaderMath), ported by hand because, like on
// the website, there is no shared model file behind it —
// tests/widgets-time-constant-curve.test.cjs lifts the real functions out
// of the website's .jsx source to prove the two agree.
//
// Placed as `![caption](/widgets/time-constant-curve)` (see ./index).
import { useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from "react-native-svg";

import { makeStyles, useColors, widgetType } from "@/lib/theme";
import { CURVE_PRESETS, curveAt, round, SLIDERS, SPAN_TAU, tickLabel } from "./curveReaderMath";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { dragAndScroll, plotDragOnTheWeb, webOnly, webPreset, webPresetGroup } from "./webOnly";

export function CurveReaderWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [values, setValues] = useState(CURVE_PRESETS[0].values);
  const [at, setAt] = useState(1); // where the point sits, in τ
  const [emptying, setEmptying] = useState(false);
  const [inSeconds, setInSeconds] = useState(false);
  const [width, onLayout] = useWidgetWidth();

  const { C, dP, R } = values;
  const here = curveAt({ C, dP, R, t: at * ((R * C) / 1000), emptying });
  const { tau, full } = here;

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 220 : 280;
  const pad = { l: narrow ? 42 : 50, r: 12, t: 14, b: 34 };
  const x = (u: number) => pad.l + (u / SPAN_TAU) * (W - pad.l - pad.r); // u in τ
  const y = (v: number) => H - pad.b - (v / (full * 1.08)) * (H - pad.t - pad.b);
  const curve = Array.from({ length: 121 }, (_, i) => {
    const u = (SPAN_TAU * i) / 120;
    const v = emptying ? full * Math.exp(-u) : full * (1 - Math.exp(-u));
    return `${x(u).toFixed(1)},${y(v).toFixed(1)}`;
  }).join(" ");
  // The starting flow, never slowing: from the start of the curve to the far
  // level in exactly one τ.
  const start: [number, number] = emptying ? [0, full] : [0, 0];
  const end: [number, number] = emptying ? [1, 0] : [1, full];
  // A short piece of the tangent at the point: its slope is the flow there.
  const slopePerTau = emptying ? -here.volume : full - here.volume; // mL per τ
  const du = 0.45;
  const tan: [[number, number], [number, number]] = [
    [at - du, here.volume - slopePerTau * du],
    [at + du, here.volume + slopePerTau * du],
  ];

  const set = (key: "C" | "dP" | "R", value: number) => setValues((prev) => ({ ...prev, [key]: value }));

  const dragTo = (locationX: number) => {
    const u = ((locationX - pad.l) / (W - pad.l - pad.r)) * SPAN_TAU;
    setAt(Math.min(SPAN_TAU, Math.max(0, Math.round(u * 20) / 20)));
  };
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const yFracs = [0, 0.25, 0.5, 0.75, 1];
  const kTicks = [0, 1, 2, 3, 4, 5];

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Read the time-constant curve"}>
      <Text style={st.title}>Read the curve</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Preset" {...webPresetGroup}>
        {CURVE_PRESETS.map((preset) => {
          const on = SLIDERS.every((s) => preset.values[s.key as "C" | "dP" | "R"] === values[s.key as "C" | "dP" | "R"]);
          return (
            <Pressable
              key={preset.name}
              onPress={() => setValues(preset.values)}
              style={[st.preset, on && st.presetOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              {...webPreset(on)}
            >
              <Text style={[st.presetText, on && st.presetTextOn]}>{preset.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Filling or emptying" {...webPresetGroup}>
        <Pressable onPress={() => setEmptying(false)} style={[st.preset, !emptying && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: !emptying }} {...webPreset(!emptying)}>
          <Text style={[st.presetText, !emptying && st.presetTextOn]}>Filling</Text>
        </Pressable>
        <Pressable onPress={() => setEmptying(true)} style={[st.preset, emptying && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: emptying }} {...webPreset(emptying)}>
          <Text style={[st.presetText, emptying && st.presetTextOn]}>Emptying</Text>
        </Pressable>
        <Pressable onPress={() => setInSeconds(false)} style={[st.preset, !inSeconds && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: !inSeconds }} {...webPreset(!inSeconds)}>
          <Text style={[st.presetText, !inSeconds && st.presetTextOn]}>Time in τ</Text>
        </Pressable>
        <Pressable onPress={() => setInSeconds(true)} style={[st.preset, inSeconds && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: inSeconds }} {...webPreset(inSeconds)}>
          <Text style={[st.presetText, inSeconds && st.presetTextOn]}>Time in seconds</Text>
        </Pressable>
      </View>

      <View style={st.controls}>
        {SLIDERS.map((slider) => (
          <RangeSlider
            key={slider.key}
            label={slider.label}
            value={values[slider.key as "C" | "dP" | "R"]}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            valueLabel={`${values[slider.key as "C" | "dP" | "R"]} ${slider.unit}`}
            onChange={(v) => set(slider.key as "C" | "dP" | "R", v)}
          />
        ))}
        <RangeSlider label="Time" value={at} min={0} max={SPAN_TAU} step={0.05} valueLabel={`${round(at, 2)} τ = ${round(at * tau, 2)} s`} onChange={setAt} />
      </View>

      <View style={[st.plotWrap, webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={emptying ? "Volume falling exponentially during emptying" : "Volume rising exponentially toward C times delta P"}>
          {yFracs.map((f) => (
            <G key={f}>
              <Line x1={pad.l} x2={W - pad.r} y1={y(full * f)} y2={y(full * f)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={pad.l - 5} y={y(full * f) + 4} textAnchor="end" fontSize={12} fill={colors.muted}>{Math.round(full * f)}</SvgText>
            </G>
          ))}
          {kTicks.map((k) => (
            <G key={k}>
              <Line x1={x(k)} x2={x(k)} y1={pad.t} y2={H - pad.b} stroke={colors.border} strokeWidth={1} />
              <SvgText x={x(k)} y={H - pad.b + 15} textAnchor="middle" fontSize={12} fill={colors.muted}>{tickLabel(k, tau, inSeconds)}</SvgText>
            </G>
          ))}
          <SvgText x={11} y={(H - pad.b + pad.t) / 2} textAnchor="middle" fontSize={12} fill={colors.muted}
            transform={`rotate(-90 11 ${(H - pad.b + pad.t) / 2})`}>
            Volume (mL)
          </SvgText>
          <Line x1={x(start[0])} y1={y(start[1])} x2={x(end[0])} y2={y(end[1])} stroke={colors.muted} strokeWidth={1.4} strokeDasharray="6 5" />
          <SvgText x={x(1) + 6} y={emptying ? y(full * 0.55) : y(full) - 5} fontSize={12} fill={colors.muted}>
            {narrow ? "starting flow: done at 1τ" : "starting flow, never slowing: done at 1τ"}
          </SvgText>
          <Polyline points={curve} fill="none" stroke={emptying ? colors.accent : colors.primary} strokeWidth={2.5} strokeLinejoin="round" />
          <Line x1={x(tan[0][0])} y1={y(tan[0][1])} x2={x(tan[1][0])} y2={y(tan[1][1])} stroke={colors.text} strokeWidth={1.6} />
          <Line x1={x(at)} x2={x(at)} y1={y(here.volume)} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Line x1={pad.l} x2={x(at)} y1={y(here.volume)} y2={y(here.volume)} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
          <Circle cx={x(at)} cy={y(here.volume)} r={7} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
        </Svg>
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={st.read}>τ = R × C = {round(tau, 2)} s</Text>
        <Text style={st.read}>Final: C × ΔP = {Math.round(full)} mL</Text>
        <Text style={[st.read, emptying || !FILLING_IN_BLUE ? st.readOut : st.readIn]}>
          {emptying ? "Emptied" : "Filled"} {Math.round(here.share * 100)}% · {Math.round(here.volume)} mL in the lung
        </Text>
        <Text style={st.read}>Flow now = gap ÷ τ = {Math.round(here.flow)} mL/s</Text>
        <Text style={st.read}>Starting flow = {emptying ? "volume" : "ΔP"} ÷ {emptying ? "τ" : "R"} = {Math.round(here.startFlow)} mL/s</Text>
      </View>

      <Text style={st.note}>
        Drag along the curve or use the time slider. The short line through the point is the slope there,
        the flow at that moment; it is always the gap still to close divided by τ, which is why each τ closes
        the same 63% of what is left.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

// The "Filled …" line is the colour of the curve it reads: blue while the
// lung fills, as on the website's own widget, amber while it empties. Web
// only for now: the phone keeps the amber it has always shown, until the
// app's own look is changed on purpose.
const FILLING_IN_BLUE = Platform.OS === "web";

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
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
