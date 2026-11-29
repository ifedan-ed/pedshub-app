// "The secant becomes the tangent" — ported from the website's
// SecantTangentWidget (SecantTangentWidget.jsx, since deleted) onto
// react-native-svg and RangeSlider. A log slider drags h toward 0 while the
// secant line through (a, f(a)) and (a+h, f(a+h)) swings onto the tangent, and
// its slope — a plain difference quotient — closes on f′(a). Three quotients:
// from the right, from the left (at |x|'s corner they settle on +1 and −1 and
// never meet, which is what "no derivative" means), and central (error shrinks
// like h², not h).
//
// Placed as `![caption](/widgets/secant-tangent)` (see ./index). The website
// draws this same component (frontend/src/components/widgets/native/), on
// react-native-web; what only a browser reads goes through ./webOnly.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect } from "react-native-svg";

import { compile, PRESET_FUNCTIONS } from "@/shared/widgets/calculusModel";
import { fmt, fmtSig, linspace, polylines, robustRange, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import {
  deriveSecant, DOMAIN_FLOOR, DOMAINS, H_MAX_EXP, H_MIN_EXP, QUOTIENTS, ratioText, type QuotientKind,
} from "./secantTangentMath";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";

export function SecantTangentWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [presetKey, setPresetKey] = useState("x2");
  const domain = DOMAINS[presetKey];
  const [a, setA] = useState(domain.aDefault);
  const [hExp, setHExp] = useState(-1);
  const [kind, setKind] = useState<QuotientKind>("right");
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("stw");

  const preset = PRESET_FUNCTIONS.find((p) => p.key === presetKey)!;
  const compiled = useMemo(() => compile(preset.expr), [preset.expr]);
  const { fn, dfn, d2fn, d3fn } = compiled;
  const h = 10 ** hExp;
  const [xMin, xMax] = domain.range;
  const clampedA = Math.min(domain.aMax, Math.max(domain.aMin, a));

  const d = useMemo(
    () => deriveSecant(fn, dfn, d2fn, d3fn, clampedA, h, kind, presetKey),
    [fn, dfn, d2fn, d3fn, clampedA, h, kind, presetKey]
  );
  const { fa, offDomain, secantSlope, tangent, hasTangent, tangentSlope, farX, nearX, rightQ, leftQ } = d;
  const floor = DOMAIN_FLOOR[presetKey];

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 220 : 280;
  const pad = { l: narrow ? 40 : 48, r: 14, t: 14, b: 32 };
  const samples = linspace(xMin, xMax, 241);
  const pts = samples.map((u) => [u, fn(u)] as [number, number]);
  const [yLo, yHi] = robustRange(pts.map(([, v]) => v), { include: [fa] });

  const x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);
  const curves = polylines(pts, x, y, yLo, yHi);

  const lineThrough = (x0: number, y0: number, slope: number) => {
    if (!Number.isFinite(slope) || !Number.isFinite(y0)) return null;
    return { x1: x(xMin), y1: y(y0 + slope * (xMin - x0)), x2: x(xMax), y2: y(y0 + slope * (xMax - x0)) };
  };
  const fNear = fn(nearX);
  const fFar = fn(farX);
  const secantLine = offDomain ? null : lineThrough(nearX, fNear, secantSlope);
  const tangentLine = hasTangent ? lineThrough(clampedA, fa, tangentSlope) : null;
  const verticalTangent = tangent.kind === "vertical" || tangent.kind === "cusp";

  const diff = Math.abs(secantSlope - tangentSlope);
  const order = kind === "central" ? 2 : 1;

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "The secant becomes the tangent"}>
      <Text style={st.title}>The secant becomes the tangent</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Function" {...webPresetGroup}>
        {PRESET_FUNCTIONS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => { setPresetKey(p.key); setA(DOMAINS[p.key].aDefault); }}
            style={[st.preset, p.key === presetKey && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: p.key === presetKey }}
            {...webPreset(p.key === presetKey)}
          >
            <Text style={[st.presetText, p.key === presetKey && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Which difference quotient" {...webPresetGroup}>
        {QUOTIENTS.map((q) => (
          <Pressable
            key={q.key}
            onPress={() => setKind(q.key)}
            style={[st.preset, q.key === kind && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: q.key === kind }}
            {...webPreset(q.key === kind)}
          >
            <Text style={[st.presetText, q.key === kind && st.presetTextOn]}>{q.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.controls}>
        <RangeSlider label="Point a" value={clampedA} min={domain.aMin} max={domain.aMax} step={0.05} valueLabel={fmt(clampedA, 2)} onChange={setA} />
        <RangeSlider
          label={kind === "left" ? "Step |h|, toward 0" : "h, toward 0"}
          name="h, log scale toward 0"
          value={hExp}
          min={H_MIN_EXP}
          max={H_MAX_EXP}
          step={0.01}
          valueLabel={h < 0.001 ? h.toExponential(1) : fmt(h, 3)}
          onChange={setHExp}
        />
      </View>

      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={`${preset.label} with the secant through two nearby points, and the tangent at a`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={[xMin, xMax]} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad}
            xCount={narrow ? 4 : 6} yCount={narrow ? 3 : 4} />
          <G clipPath={`url(#${clipId})`}>
            {curves.map((points, i) => <Polyline key={i} points={points} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
            {secantLine && <Line x1={secantLine.x1} y1={secantLine.y1} x2={secantLine.x2} y2={secantLine.y2} stroke={colors.accent} strokeWidth={2} strokeDasharray="7 5" />}
            {tangentLine && <Line x1={tangentLine.x1} y1={tangentLine.y1} x2={tangentLine.x2} y2={tangentLine.y2} stroke={colors.text} strokeWidth={1.6} />}
            {verticalTangent && <Line x1={x(clampedA)} x2={x(clampedA)} y1={pad.t} y2={H - pad.b} stroke={colors.text} strokeWidth={1.6} />}
            <Line x1={x(clampedA)} x2={x(clampedA)} y1={y(fa)} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
            {!offDomain && Number.isFinite(fNear) && <Circle cx={x(nearX)} cy={y(fNear)} r={kind === "central" ? 5 : 6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
            {!offDomain && Number.isFinite(fFar) && <Circle cx={x(farX)} cy={y(fFar)} r={5} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
            {kind === "central" && Number.isFinite(fa) && <Circle cx={x(clampedA)} cy={y(fa)} r={3.5} fill={colors.text} stroke={colors.card} strokeWidth={1.5} />}
          </G>
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label={`f(x) = ${preset.label}`} />
        <LegendKey color={colors.accent} label={
          `secant, slope = ${kind === "central" ? "[f(a+h) − f(a−h)] / 2h" : kind === "left" ? "[f(a) − f(a−h)] / h" : "[f(a+h) − f(a)] / h"}`
        } />
        <LegendKey color={colors.text} label="tangent at a" />
      </View>

      {offDomain && (
        <Text style={st.error} accessibilityRole="alert" {...webOnly({ role: "status" as const })}>
          {floor?.why}: a − h = {fmt(clampedA - h, 3)} is off the domain. Move a to the right or make h smaller.
        </Text>
      )}

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={st.read}>a = {fmt(clampedA, 3)}, h = {kind === "left" ? "−" : ""}{fmtSig(h, 3)}</Text>
        <Text style={[st.read, st.readOut]}>Secant slope = {offDomain ? "none (off the domain)" : fmt(secantSlope, 5)}</Text>
        <Text style={[st.read, !hasTangent && st.flag]}>
          {hasTangent && <>True tangent, f′(a) = {fmt(tangentSlope, 5)}</>}
          {verticalTangent && <>Vertical tangent — no finite derivative at a = {fmt(clampedA, 2)}</>}
          {tangent.kind === "corner" && <>No derivative at a corner: the two sides give different slopes</>}
          {tangent.kind === "undefined" && <>f′(a) is undefined here</>}
        </Text>
        <Text style={[st.read, tangent.kind === "corner" && st.flag]}>
          At this h: from the left {fmt(leftQ, 4, { nan: "off the domain" })}, from the right {fmt(rightQ, 4)}
        </Text>
        {hasTangent && !offDomain && (
          <>
            <Text style={[st.read, diff < 0.01 && st.flag]}>|secant − tangent| = {fmtSig(diff, 3)}</Text>
            <Text style={st.read}>
              {kind === "central"
                ? <>(secant − tangent) ÷ h² = {fmtSig(d.scaled, 4)}; f‴(a)/6 = {fmtSig(d.predicted, 4)}</>
                : <>(secant − tangent) ÷ h = {fmtSig(d.scaled, 4)}; {kind === "left" ? "−" : ""}f″(a)/2 = {fmtSig(d.predicted, 4)}</>}
            </Text>
            <Text style={st.read}>
              Error at h: {fmtSig(Math.abs(d.err1), 3)}; at h/10: {fmtSig(Math.abs(d.err2), 3)} — {ratioText(d.err1, d.err2)}
              {" "}({order === 1 ? "first order: error ∝ h, so ÷10" : "second order: error ∝ h², so ÷100"})
            </Text>
          </>
        )}
      </View>

      <Text style={st.note}>
        Slide h toward 0: the secant through the two marked points swings onto the tangent line, and its
        slope — a difference quotient anyone can work out with a calculator — closes on f′(a). The one-sided
        quotient&apos;s error shrinks in proportion to h (by about f″(a)/2 × h); the central difference
        cancels that term, so its error shrinks like h². Try |x| at a = 0: from the right the slope is +1,
        from the left −1, however small h gets — a corner has no derivative.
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
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  error: { ...widgetType.flag, color: colors.accent, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
