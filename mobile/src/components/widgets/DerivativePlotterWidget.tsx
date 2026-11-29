// "f and f′, together" — ported from the website's DerivativePlotterWidget
// (DerivativePlotterWidget.jsx, since deleted) onto react-native-svg: the
// reader types f(x) (or picks a preset) and sees the function and its
// derivative on the same axes, with one point dragged along f showing the
// tangent there and the matching point on f′. An f″ toggle adds the second
// derivative and the second-derivative test.
//
// The derivative is symbolic (the shared calculusModel's own differentiate),
// not a numerical estimate, so it is exact wherever f is. Where f′ does not
// exist the readout says why instead of printing NaN.
//
// Placed as `![caption](/widgets/derivative-plotter)`; ./DerivativePlotterSecondWidget
// opens this on x³ − 3x with f″ showing, the way the website's
// `derivative-plotter-second` registry entry wraps it. The website draws
// this same component (frontend/src/components/widgets/native/), on
// react-native-web; what only a browser reads goes through ./webOnly.
import { useMemo, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect } from "react-native-svg";

import { classifyDerivative, compile, formatExpression, type DerivClass } from "@/shared/widgets/calculusModel";
import { fmt, linspace, polylines, robustRange, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { clamp, PLOTTER_PRESETS, pointStep, readRange, secondDerivativeVerdict } from "./derivativePlotterMath";
import { dragAndScroll, plotDragOnTheWeb, webNumberBox, webNumberText, webOnly, webPreset, webPresetGroup } from "./webOnly";

type Compiled =
  | { fn: (x: number) => number; dfn: (x: number) => number; d2fn: (x: number) => number; echo: string; error: null }
  | { fn?: undefined; error: string };

export function DerivativePlotterWidget({
  caption, initialExpr = "x^2", initialPoint = 1, initialShowSecond = false,
}: { caption?: string; initialExpr?: string; initialPoint?: number; initialShowSecond?: boolean }) {
  const colors = useColors();
  const st = useStyles();
  const initialPreset = PLOTTER_PRESETS.find((p) => p.expr === initialExpr);
  const startRange = initialPreset ? initialPreset.range : (PLOTTER_PRESETS[0].range as [number, number]);
  const [text, setText] = useState(initialExpr);
  const [point, setPoint] = useState(initialPoint);
  const [loText, setLoText] = useState(String(startRange[0]));
  const [hiText, setHiText] = useState(String(startRange[1]));
  const [showSecond, setShowSecond] = useState(initialShowSecond);
  const [lastRange, setLastRange] = useState<[number, number]>(startRange);
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("dpw");

  const compiled = useMemo<Compiled>(() => {
    try {
      const c = compile(text);
      return { fn: c.fn, dfn: c.dfn, d2fn: c.d2fn, echo: formatExpression(c.ast), error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not read that expression" };
    }
  }, [text]);

  const rangeRead = readRange(loText, hiText);
  // The last range two valid typed numbers gave, remembered the way the
  // website's own `lastRange` ref does — but as state set during render
  // (React's documented "adjusting state as you render" escape hatch, not a
  // ref mutation), since bad input (a cleared field, hi <= lo) must still
  // show the last good window rather than snapping back to the preset's.
  if (rangeRead.range && (rangeRead.range[0] !== lastRange[0] || rangeRead.range[1] !== lastRange[1])) {
    setLastRange(rangeRead.range);
  }
  const [xMin, xMax] = rangeRead.range || lastRange;
  const x0 = clamp(point, xMin, xMax);
  const step = pointStep(xMin, xMax);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 240 : 300;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 14, b: 32 };

  const sampled = useMemo(() => {
    if (compiled.error || !compiled.fn) return null;
    const xs = linspace(xMin, xMax, 481);
    const f = xs.map((u) => [u, compiled.fn(u)] as [number, number]);
    const dd = xs.map((u) => [u, compiled.dfn(u)] as [number, number]);
    const d2 = showSecond ? xs.map((u) => [u, compiled.d2fn(u)] as [number, number]) : [];
    return { f, d: dd, d2 };
  }, [compiled, xMin, xMax, showSecond]);

  let yLo = -1;
  let yHi = 1;
  let fAt = NaN;
  let deriv: DerivClass = { kind: "undefined", value: NaN, left: NaN, right: NaN, label: "undefined" };
  let d2At = NaN;
  if (sampled && compiled.fn) {
    fAt = compiled.fn(x0);
    deriv = classifyDerivative(compiled.fn, compiled.dfn, x0);
    d2At = compiled.d2fn(x0);
    const values = [...sampled.f, ...sampled.d, ...sampled.d2].map(([, v]) => v);
    [yLo, yHi] = robustRange(values, { include: [fAt] });
  }
  const x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);

  const fLines = sampled ? polylines(sampled.f, x, y, yLo, yHi) : [];
  const dLines = sampled ? polylines(sampled.d, x, y, yLo, yHi) : [];
  const d2Lines = sampled && showSecond ? polylines(sampled.d2, x, y, yLo, yHi) : [];

  let tangentLine: { x1: number; y1: number; x2: number; y2: number } | null = null;
  const vertical = deriv.kind === "vertical" || deriv.kind === "cusp";
  if (sampled && deriv.kind === "ok" && Number.isFinite(fAt)) {
    const span = (xMax - xMin) * 0.18;
    tangentLine = { x1: x(x0 - span), y1: y(fAt - deriv.value * span), x2: x(x0 + span), y2: y(fAt + deriv.value * span) };
  }

  const dragTo = (locationX: number) => {
    if (compiled.error) return;
    const u = xMin + ((locationX - pad.l) / (W - pad.l - pad.r)) * (xMax - xMin);
    setPoint(Math.round(clamp(u, xMin, xMax) / step) * step);
  };
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => !compiled.error,
    // As before on a phone (a move takes the drag up again; the drag keeps
    // the gesture); in a browser the page's scroll ends it (./webOnly).
    onMoveShouldSetPanResponder: () => !compiled.error && dragAndScroll.onMoveShouldSetPanResponder(),
    onPanResponderTerminationRequest: dragAndScroll.onPanResponderTerminationRequest,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const verdict = showSecond && deriv.kind === "ok" ? secondDerivativeVerdict(deriv.value, d2At) : null;
  const at = fmt(x0, 2);

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "A function and its derivative, together"}>
      <Text style={st.title}>f and f′, together</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Function" {...webPresetGroup}>
        {PLOTTER_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => { setText(p.expr); setLoText(String(p.range[0])); setHiText(String(p.range[1])); setPoint(clamp(point, p.range[0], p.range[1])); }}
            style={[st.preset, p.expr === text && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: p.expr === text }}
            {...webPreset(p.expr === text)}
          >
            <Text style={[st.presetText, p.expr === text && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Curves shown" {...webPresetGroup}>
        <Pressable onPress={() => setShowSecond(!showSecond)} style={[st.preset, showSecond && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: showSecond }}
          {...webPreset(showSecond)}>
          <Text style={[st.presetText, showSecond && st.presetTextOn]}>Show f″ too</Text>
        </Pressable>
      </View>

      <View style={st.controls}>
        <View style={st.control}>
          <View style={st.controlHead}><Text style={st.controlLabel}>f(x) =</Text></View>
          <TextInput
            style={[st.input, compiled.error ? st.inputInvalid : null]}
            value={text}
            onChangeText={setText}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            accessibilityLabel="f(x), typed as an expression in x"
            {...webOnly({ "aria-invalid": Boolean(compiled.error) })}
          />
          {compiled.fn && <Text style={st.echo}>read as: {compiled.echo}</Text>}
        </View>
        <View style={st.control}>
          <View style={st.controlHead}><Text style={st.controlLabel}>x-range</Text></View>
          <View style={st.rangeRow}>
            <TextInput style={[st.input, st.rangeInput, rangeInputOnTheWeb, rangeRead.error ? st.inputInvalid : null]} value={loText} onChangeText={(typed) => setLoText(webNumberText(typed))}
              keyboardType="numeric" accessibilityLabel="x-range, left end" {...decimalOnTheWeb}
              {...webNumberBox(loText, {}, setLoText)} />
            <Text style={st.rangeTo}>to</Text>
            <TextInput style={[st.input, st.rangeInput, rangeInputOnTheWeb, rangeRead.error ? st.inputInvalid : null]} value={hiText} onChangeText={(typed) => setHiText(webNumberText(typed))}
              keyboardType="numeric" accessibilityLabel="x-range, right end" {...decimalOnTheWeb}
              {...webNumberBox(hiText, {}, setHiText)} />
          </View>
        </View>
        <RangeSlider label="Point x" value={x0} min={xMin} max={xMax} step={step} valueLabel={at} onChange={setPoint} />
      </View>

      {compiled.error ? <Text style={st.error} accessibilityRole="alert">Can&apos;t plot that: {compiled.error}</Text> : null}
      {rangeRead.error ? <Text style={st.error} accessibilityRole="alert">{rangeRead.error} Showing {xMin} to {xMax}.</Text> : null}

      <View style={[st.plotWrap, !compiled.error && webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={compiled.error ? "No curve to show until the expression is fixed" : `${text} and its derivative, with the tangent at x = ${at}`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={[xMin, xMax]} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad}
            xCount={narrow ? 4 : 6} yCount={narrow ? 4 : 5} />
          {sampled && (
            <G clipPath={`url(#${clipId})`}>
              {fLines.map((pts, i) => <Polyline key={`f${i}`} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
              {dLines.map((pts, i) => <Polyline key={`d${i}`} points={pts} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray="5 3" />)}
              {d2Lines.map((pts, i) => <Polyline key={`s${i}`} points={pts} fill="none" stroke={colors.teal} strokeWidth={2} strokeLinejoin="round" strokeDasharray="1.5 3.5" />)}
              <Line x1={x(x0)} x2={x(x0)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
              {tangentLine && <Line x1={tangentLine.x1} y1={tangentLine.y1} x2={tangentLine.x2} y2={tangentLine.y2} stroke={colors.text} strokeWidth={1.6} />}
              {vertical && Number.isFinite(fAt) && <Line x1={x(x0)} x2={x(x0)} y1={y(fAt) - 40} y2={y(fAt) + 40} stroke={colors.text} strokeWidth={1.6} />}
              {Number.isFinite(fAt) && <Circle cx={x(x0)} cy={y(fAt)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
              {deriv.kind === "ok" && <Circle cx={x(x0)} cy={y(deriv.value)} r={5} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
              {showSecond && Number.isFinite(d2At) && <Circle cx={x(x0)} cy={y(d2At)} r={4} fill={colors.text} stroke={colors.card} strokeWidth={1.5} />}
            </G>
          )}
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label="f(x)" />
        <LegendKey color={colors.accent} label="f′(x)" />
        {showSecond && <LegendKey color={colors.teal} label="f″(x)" />}
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {compiled.error ? (
          <Text style={st.read}>Fix the expression to see f and f′.</Text>
        ) : (
          <>
            <Text style={[st.read, st.readIn]}>f({at}) = {fmt(fAt, 4)}</Text>
            <Text style={[st.read, st.readOut, deriv.kind !== "ok" && st.flag]}>
              f′({at}) = {deriv.kind === "ok" ? fmt(deriv.value, 4) : deriv.label}
            </Text>
            {deriv.kind === "corner" && (
              <Text style={st.read}>Slope just left: {fmt(deriv.left, 3)}; just right: {fmt(deriv.right, 3)}</Text>
            )}
            {showSecond && <Text style={[st.read, st.readD2]}>f″({at}) = {fmt(d2At, 4)}</Text>}
            {verdict && <Text style={[st.read, verdict.startsWith("f′ = 0") && st.flag]}>{verdict}</Text>}
          </>
        )}
      </View>

      <Text style={st.note}>
        Drag along f, or use the slider. f′ is worked out symbolically from what you type, so it is exact —
        the tangent&apos;s slope on f always equals the height of f′ at the same x.
        {showSecond ? " f″ is the slope of f′: where f′ crosses zero, the sign of f″ says whether f has a minimum or a maximum there." : ""}
        {" "}Check &quot;read as&quot;: 1/2x means (1/2)·x; type 1/(2x) for the other.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

// The x-range boxes in a browser: a keypad with a decimal point, as the
// site's own widget asked for (inputMode="decimal"); "numeric" would offer
// whole numbers alone. On a phone, keyboardType="numeric" as before.
const decimalOnTheWeb = webOnly({ inputMode: "decimal" as const });
// And there each box may shrink below a browser input's own width (about
// 20 characters), as the site's .aw-range-row did, or the pair runs past the
// card on a phone-sized window. A phone's TextInput shrinks already.
const rangeInputOnTheWeb = webOnly({ minWidth: 0 });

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
  control: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  controlHead: { flexDirection: "row", justifyContent: "space-between" },
  controlLabel: { ...widgetType.label, color: colors.muted },
  input: { ...widgetType.input, padding: 8, minHeight: 36, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text },
  inputInvalid: { borderColor: colors.accent },
  echo: { ...widgetType.echo, color: colors.muted },
  rangeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  rangeInput: { flex: 1 },
  rangeTo: { color: colors.muted },
  error: { ...widgetType.flag, color: colors.accent, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  readD2: { color: colors.teal, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
