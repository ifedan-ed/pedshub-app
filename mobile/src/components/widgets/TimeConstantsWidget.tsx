// "One breath, two time constants": a lung filled through one resistance and
// emptied through another — ported from the website's TimeConstantsWidget
// (TimeConstantsWidget.jsx, since deleted) onto react-native-svg and
// RangeSlider. breathModel and DRIVING_PRESSURE are timeConstantModel.js
// (src/shared/widgets, the one copy, which the website runs too); SLIDERS,
// START, PRESETS and fmt are this widget's own local data
// (./timeConstantsMath).
//
// Placed as `![caption](/widgets/time-constants)` (see ./index).
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { G, Line, Polyline, Text as SvgText } from "react-native-svg";

import { breathModel, type BreathModel, type BreathPoint } from "@/shared/widgets/timeConstantModel";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { fmt, PRESETS, SLIDERS, START, subLabel, type TCSlider } from "./timeConstantsMath";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";

type Values = { C: number; Ri: number; Re: number; rate: number; Ti: number; dP: number; Vt: number; mode: "pc" | "vc" };

function Plot({ model, width }: { model: BreathModel; width: number }) {
  const colors = useColors();
  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 210 : 270;
  const pad = { l: narrow ? 38 : 46, r: 10, t: 12, b: 32 };
  const { points, full, trapped } = model;
  const t1 = points[points.length - 1].t;
  const vmax = Math.max(full, ...points.map((p) => p.v)) * 1.12;
  const x = (t: number) => pad.l + (t / t1) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / vmax) * (H - pad.t - pad.b);

  const segments: { phase: BreathPoint["phase"]; pts: BreathPoint[] }[] = [];
  let current: { phase: BreathPoint["phase"]; pts: BreathPoint[] } | null = null;
  for (const point of points) {
    if (!current || current.phase !== point.phase) {
      const joint: BreathPoint | null = current ? current.pts[current.pts.length - 1] : null;
      current = { phase: point.phase, pts: joint ? [joint] : [] };
      segments.push(current);
    }
    current.pts.push(point);
  }

  const yTicks = 4;
  const tStep = t1 > 12 ? 4 : t1 > 6 ? 2 : t1 > 3 ? 1 : 0.5;
  const tTicks: number[] = [];
  for (let s = 0; s <= t1 + 1e-6; s += tStep) tTicks.push(s);

  return (
    <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
      accessibilityLabel="Lung volume over four breaths, starting from an empty lung">
      {Array.from({ length: yTicks + 1 }, (_, k) => {
        const v = (vmax / 1.12) * (k / yTicks);
        return (
          <G key={`y${k}`}>
            <Line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
            <SvgText x={pad.l - 5} y={y(v) + 4} textAnchor="end" fontSize={12} fill={colors.muted}>{Math.round(v)}</SvgText>
          </G>
        );
      })}
      {tTicks.map((s) => (
        <SvgText key={`t${s}`} x={x(s)} y={H - pad.b + 15} textAnchor="middle" fontSize={12} fill={colors.muted}>
          {tStep < 1 ? s.toFixed(1) : s}
        </SvgText>
      ))}
      <SvgText x={(pad.l + W - pad.r) / 2} y={H - 3} textAnchor="middle" fontSize={12} fill={colors.muted}>Time (s)</SvgText>
      <SvgText x={11} y={(H - pad.b + pad.t) / 2} textAnchor="middle" fontSize={12} fill={colors.muted}
        transform={`rotate(-90 11 ${(H - pad.b + pad.t) / 2})`}>
        Volume above PEEP (mL)
      </SvgText>

      <Line x1={pad.l} x2={W - pad.r} y1={y(full)} y2={y(full)} stroke={colors.primary} strokeWidth={1} strokeDasharray="4 4" opacity={0.8} />
      <SvgText x={W - pad.r} y={y(full) - 5} textAnchor="end" fontSize={12} fill={colors.primary}>
        {model.mode === "vc" ? `set tidal volume = ${Math.round(full)} mL` : `full breath, C × ΔP = ${Math.round(full)} mL`}
      </SvgText>
      {trapped > 0.5 && (
        <>
          <Line x1={pad.l} x2={W - pad.r} y1={y(trapped)} y2={y(trapped)} stroke={colors.accent} strokeWidth={1} strokeDasharray="2 4" />
          <SvgText x={pad.l + 4} y={y(trapped) - 5} fontSize={12} fill={colors.accent}>
            trapped gas, settled: {Math.round(trapped)} mL
          </SvgText>
        </>
      )}
      {segments.map((segment, i) => (
        <Polyline
          key={i}
          points={segment.pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")}
          fill="none"
          stroke={segment.phase === "in" ? colors.primary : colors.accent}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

export function TimeConstantsWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [values, setValues] = useState<Values>({ ...START, ...PRESETS[0].values });
  const [width, onLayout] = useWidgetWidth();
  const model = useMemo(() => breathModel({ ...values, drivingPressure: values.dP }), [values]);
  const set = (key: TCSlider["key"], value: number) => setValues((prev) => ({ ...prev, [key]: value }));
  const vc = values.mode === "vc";
  const shown = SLIDERS.filter((slider) => !slider.mode || slider.mode === values.mode);

  // A hair under three is three: 1.2 s ÷ 0.4 s lands on 2.9999… in floating point.
  const shortOut = model.teInTauE < 2.995;
  const shortIn = !vc && model.tiInTauI < 2.995;

  // Screen readers hear one short sentence once the sliders stop moving,
  // rather than six readouts on every step of a drag.
  const [spoken, setSpoken] = useState("");
  const summary = `Expiratory time ${fmt(model.teInTauE, 1)} expiratory time constants; `
    + `trapped gas ${Math.round(model.trapped)} millilitres, auto-PEEP ${fmt(model.autoPeep, 1)} centimetres of water; `
    + (vc ? `plateau ${fmt(model.plateau, 1)} above PEEP.` : `delivered tidal volume ${Math.round(model.tidal)} millilitres.`);
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(summary), 700);
    return () => clearTimeout(timer);
  }, [summary]);

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "One breath, two time constants"}>
      <Text style={st.title}>One breath, two time constants</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Preset" {...webPresetGroup}>
        {PRESETS.map((preset) => {
          const on = Object.keys(preset.values).every((key) => preset.values[key as keyof typeof preset.values] === values[key as keyof Values]);
          return (
            <Pressable key={preset.name} onPress={() => setValues((prev) => ({ ...prev, ...preset.values }))}
              style={[st.preset, on && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} {...webPreset(on)}>
              <Text style={[st.presetText, on && st.presetTextOn]}>{preset.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Pressure or volume control" {...webPresetGroup}>
        <Pressable onPress={() => setValues((prev) => ({ ...prev, mode: "pc" }))} style={[st.preset, !vc && st.presetOn]}
          accessibilityRole="radio" accessibilityState={{ selected: !vc }} {...webPreset(!vc)}>
          <Text style={[st.presetText, !vc && st.presetTextOn]}>Pressure control</Text>
        </Pressable>
        <Pressable onPress={() => setValues((prev) => ({ ...prev, mode: "vc" }))} style={[st.preset, vc && st.presetOn]}
          accessibilityRole="radio" accessibilityState={{ selected: vc }} {...webPreset(vc)}>
          <Text style={[st.presetText, vc && st.presetTextOn]}>Volume control</Text>
        </Pressable>
      </View>

      <View style={st.controls}>
        {shown.map((slider) => (
          <RangeSlider
            key={slider.key}
            label={subLabel(slider.label)}
            value={values[slider.key]}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            valueLabel={`${slider.key === "Ti" ? fmt(model.ti) : values[slider.key]} ${slider.unit}`}
            onChange={(v) => set(slider.key, v)}
          />
        ))}
      </View>

      <View style={st.plotWrap} onLayout={onLayout}>
        <Plot model={model} width={width} />
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label={<>breathing in (τ<Text style={st.subscript}>I</Text>)</>} />
        <LegendKey color={colors.accent} label={<>breathing out (τ<Text style={st.subscript}>E</Text>)</>} />
      </View>

      <Text style={st.srOnly} accessibilityLiveRegion="polite">{spoken}</Text>

      {/* In a browser only the sentence above is announced, as on the site's
          own widget; the lines below are read where they stand. A second
          live region would have every move said twice. */}
      <View style={st.readout} accessibilityLiveRegion="polite" {...webOnly({ "aria-live": "off" as const })}>
        <Text style={[st.read, st.readIn]}>τ<Text style={st.subscript}>I</Text> = R<Text style={st.subscript}>I</Text> × C = {fmt(model.tauI)} s</Text>
        <Text style={[st.read, st.readOut]}>τ<Text style={st.subscript}>E</Text> = R<Text style={st.subscript}>E</Text> × C = {fmt(model.tauE)} s</Text>
        <Text style={st.read}>T<Text style={st.subscript}>E</Text> = {fmt(model.te)} s = {fmt(model.teInTauE, 1)} τ<Text style={st.subscript}>E</Text></Text>
        <Text style={[st.read, shortIn && st.flag]}>
          Inspiration reaches {Math.round(model.inspiredShare * 100)}% of the way
          {shortIn ? <> (T<Text style={st.subscript}>I</Text> under 3 τ<Text style={st.subscript}>I</Text>)</> : null}
        </Text>
        <Text style={[st.read, shortOut && st.flag]}>
          Trapped gas ≈ {Math.round(model.trapped)} mL
          {shortOut ? <> (T<Text style={st.subscript}>E</Text> under 3 τ<Text style={st.subscript}>E</Text>)</> : null}
        </Text>
        <Text style={[st.read, model.autoPeep >= 0.5 && st.flag]}>
          Auto-PEEP ≈ trapped ÷ C = {fmt(model.autoPeep, 1)} cm H₂O
        </Text>
        {vc
          ? <Text style={st.read}>Plateau above PEEP ≈ {fmt(model.plateau, 1)} cm H₂O (set volume {Math.round(model.tidal)} mL)</Text>
          : <Text style={st.read}>Delivered tidal volume ≈ {Math.round(model.tidal)} mL</Text>}
      </View>

      <Text style={st.note}>
        A single lung unit with passive expiration.{" "}
        {vc
          ? "Volume control: the set volume goes in at a constant flow on top of any trapped gas, so trapping raises the plateau pressure."
          : `Pressure control, ${values.dP} cm H₂O above PEEP: trapped gas leaves less room for the set pressure to push, so trapping shrinks the delivered tidal volume.`}
        {" "}The trace starts from an empty lung, so gas left behind by each breath can be seen stacking
        up; the readouts give where it settles.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

function LegendKey({ color, label }: { color: string; label: ReactNode }) {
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
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  srOnly: { position: "absolute", width: 1, height: 1, opacity: 0 },
  subscript: { ...widgetType.sub },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
