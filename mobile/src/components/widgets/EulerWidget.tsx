// Euler's method on a slope field — ported from the website's EulerWidget
// (EulerWidget.jsx, since deleted) onto react-native-svg. The reader types
// dy/dt = F(t, y) (or picks a preset), and sees:
//
// - the slope field: at every point of the plane, a short segment with the
//   slope F(t, y) — the equation drawn before it is solved;
// - Euler's polyline: from (0, y₀), follow the slope for Δt, recompute, repeat;
// - the true solution — exact where the preset has a closed form, otherwise a
//   fine fourth-order Runge–Kutta solution, labelled as numerical.
//
// The readouts put Euler's error at Δt beside its error at Δt/2: about half,
// because Euler is a first-order method. ODE_PRESETS, compileRate, eulerSolve,
// rk4Solve and defaultParams are odeModel.js (src/shared/widgets, the one
// copy, which the website runs too); ratioText is this widget's own small
// piece of wording (./eulerMath).
//
// Placed as `![caption](/widgets/euler-method)`; ./SlopeFieldWidget opens
// it on the logistic equation, the way the website's `slope-field` registry
// entry wraps it. The website draws this same component (on
// react-native-web); what only a browser reads goes through ./webOnly, so
// the phone is unchanged.
import { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { compileRate, defaultParams, eulerSolve, rk4Solve, ODE_PRESETS, type OdePreset } from "@/shared/widgets/odeModel";
import { fmt, fmtSig, linspace, polylines, robustRange, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { ratioText } from "./eulerMath";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";

type Rate = { F: (t: number, y: number) => number; error: null } | { F?: undefined; error: string };

export function EulerWidget({ caption, initialPreset = "decay" }: { caption?: string; initialPreset?: string }) {
  const colors = useColors();
  const st = useStyles();
  const start = ODE_PRESETS.find((p) => p.key === initialPreset) || ODE_PRESETS[0];
  const [presetKey, setPresetKey] = useState<string>(start.key); // or "custom"
  const [params, setParams] = useState<Record<string, number>>(defaultParams(start));
  const [customText, setCustomText] = useState(start.expr(defaultParams(start)));
  const [dt, setDt] = useState(0.5);
  const [y0, setY0] = useState(start.y0);
  const [T, setT] = useState(start.T);
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("euw");

  const preset: OdePreset | null = ODE_PRESETS.find((p) => p.key === presetKey) || null;
  const text = preset ? preset.expr(params) : customText;

  const rate = useMemo<Rate>(() => {
    try {
      return { F: compileRate(text), error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not read that equation" };
    }
  }, [text]);

  const solved = useMemo(() => {
    if (!rate.F) return null;
    const euler = eulerSolve(rate.F, y0, T, dt);
    const half = eulerSolve(rate.F, y0, T, dt / 2);
    const exactFn = preset?.exact ? preset.exact(params, y0) : null;
    const ref = exactFn
      ? { points: linspace(0, T, 241).map((t) => [t, exactFn(t)] as [number, number]), blewUp: false, at: null as number | null, exact: true }
      : { ...rk4Solve(rate.F, y0, T, T / 2000), exact: false };
    const refEnd = ref.blewUp ? NaN : ref.points[ref.points.length - 1][1];
    return { euler, half, ref, refEnd };
  }, [rate, y0, T, dt, preset, params]);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 250 : 300;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 14, b: 32 };

  const allY = solved ? [...solved.euler.points, ...solved.ref.points].map(([, v]) => v) : [];
  const [yLo, yHi] = robustRange(allY, { include: [y0, 0], padFrac: 0.1 });
  const x = (u: number) => pad.l + (u / T) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);

  // The slope field: a short segment at each grid point, all the same length
  // on screen whatever the slope — cheap enough to redo on every render.
  const field: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (rate.F) {
    const cols = narrow ? 13 : 19;
    const rows = narrow ? 9 : 11;
    const pxPerT = (W - pad.l - pad.r) / T;
    const pxPerY = (H - pad.t - pad.b) / (yHi - yLo);
    const halfLen = narrow ? 8 : 10;
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const t = (T * (i + 0.5)) / cols;
        const v = yLo + ((yHi - yLo) * (j + 0.5)) / rows;
        const s = rate.F(t, v);
        if (!Number.isFinite(s)) continue;
        const dxp = pxPerT;
        const dyp = -s * pxPerY;
        const len = Math.hypot(dxp, dyp) || 1;
        const cx = x(t);
        const cy = y(v);
        field.push({ x1: cx - (dxp / len) * halfLen, y1: cy - (dyp / len) * halfLen, x2: cx + (dxp / len) * halfLen, y2: cy + (dyp / len) * halfLen });
      }
    }
  }

  const refLines = solved ? polylines(solved.ref.points, x, y, yLo, yHi) : [];
  const eulerLine = solved ? polylines(solved.euler.points, x, y, yLo, yHi) : [];
  const showDots = Boolean(solved && solved.euler.points.length <= 120);

  const eulerEnd = solved && !solved.euler.blewUp ? solved.euler.points[solved.euler.points.length - 1][1] : NaN;
  const halfEnd = solved && !solved.half.blewUp ? solved.half.points[solved.half.points.length - 1][1] : NaN;
  const err1 = solved ? Math.abs(eulerEnd - solved.refEnd) : NaN;
  const err2 = solved ? Math.abs(halfEnd - solved.refEnd) : NaN;
  const steps = Math.ceil(T / dt - 1e-9);

  const choose = (p: OdePreset) => {
    setPresetKey(p.key);
    setParams(defaultParams(p));
    setY0(p.y0);
    setT(p.T);
  };

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Euler's method on a slope field"}>
      <Text style={st.title}>Euler&apos;s method: following the slope field</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Equation" {...webPresetGroup}>
        {ODE_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => choose(p)}
            style={[st.preset, p.key === presetKey && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: p.key === presetKey }}
            {...webPreset(p.key === presetKey)}
          >
            <Text style={[st.presetText, p.key === presetKey && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.controls}>
        <View style={st.control}>
          <View style={st.controlHead}><Text style={st.controlLabel}>dy/dt =</Text></View>
          <TextInput
            style={[st.input, rate.error ? st.inputInvalid : null]}
            value={text}
            onChangeText={(v) => { setPresetKey("custom"); setCustomText(v); }}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            accessibilityLabel="dy/dt, typed in t and y"
            {...webOnly({ "aria-invalid": Boolean(rate.error) })}
          />
        </View>
        {/* name: what the site's own widget called each slider, for a screen reader in a browser. */}
        <RangeSlider label="Step Δt" name="Step size, delta t" value={dt} min={0.05} max={1} step={0.05} valueLabel={fmt(dt, 2)} onChange={setDt} />
        <RangeSlider label="Start value y₀" name="Starting value y0" value={y0} min={-5} max={20} step={0.1} valueLabel={fmt(y0, 1)} onChange={setY0} />
        <RangeSlider label="End time" value={T} min={1} max={20} step={0.5} valueLabel={fmt(T, 1)} onChange={setT} />
        {preset?.params.map((q) => (
          <RangeSlider key={q.key} label={q.label} name={`Parameter ${q.label}`} value={params[q.key]} min={q.min} max={q.max} step={q.step} valueLabel={fmt(params[q.key], 2)}
            onChange={(v) => setParams((prev) => ({ ...prev, [q.key]: v }))} />
        ))}
      </View>

      {rate.error ? <Text style={st.error} accessibilityRole="alert">Can&apos;t use that: {rate.error}</Text> : null}
      {/* In a browser these three are a status, as on the site's own widget:
          said when the reader pauses, not over what they are doing. */}
      {presetKey === "decay" && params.k * dt > 2 ? (
        <Text style={st.error} accessibilityRole="alert" {...webStatus}>
          Unstable: each step multiplies y by 1 − kΔt = {fmt(1 - params.k * dt, 2)}, so Euler&apos;s values flip sign
          and grow instead of decaying. For decay, Euler needs Δt &lt; 2/k = {fmt(2 / params.k, 2)}.
        </Text>
      ) : null}
      {solved?.euler.blewUp ? (
        <Text style={st.error} accessibilityRole="alert" {...webStatus}>
          Euler&apos;s steps blew up at t = {fmt(solved.euler.at ?? NaN, 2)}: the values ran off past 10⁸. Make Δt smaller
          {solved.ref.blewUp ? " — though here the true solution blows up too" : ""}.
        </Text>
      ) : null}
      {solved?.ref.blewUp ? (
        <Text style={st.error} accessibilityRole="alert" {...webStatus}>The solution itself runs off to infinity near t = {fmt(solved.ref.at ?? NaN, 2)}.</Text>
      ) : null}

      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={`Slope field of dy/dt = ${text}, with Euler steps of ${fmt(dt, 2)} and the true solution`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={[0, T]} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad}
            xCount={narrow ? 4 : 6} yCount={narrow ? 4 : 5} />
          <G clipPath={`url(#${clipId})`}>
            {field.map((s, i) => <Line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={colors.muted} strokeWidth={1.3} opacity={0.55} strokeLinecap="round" />)}
            {refLines.map((pts, i) => <Polyline key={`r${i}`} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
            {eulerLine.map((pts, i) => <Polyline key={`e${i}`} points={pts} fill="none" stroke={colors.accent} strokeWidth={2.2} strokeLinejoin="round" />)}
            {showDots && solved?.euler.points.map(([t, v]) => (
              <Circle key={t} cx={x(t)} cy={y(v)} r={3} fill={colors.accent} stroke={colors.card} strokeWidth={1} />
            ))}
          </G>
          {/* The time axis's name, as on the site's own widget; the phone's plot never had one. */}
          {Platform.OS === "web" ? (
            <SvgText x={(pad.l + W - pad.r) / 2} y={H - 3} textAnchor="middle" fontSize={12} fill={colors.muted}>t</SvgText>
          ) : null}
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.muted} label="slope field" dim />
        <LegendKey color={colors.primary} label={solved?.ref.exact ? "exact solution" : "reference (RK4, numerical)"} />
        <LegendKey color={colors.accent} label={`Euler, Δt = ${fmt(dt, 2)}`} />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {solved ? (
          <>
            <Text style={[st.read, st.readOut]}>Euler, {steps} steps: y({fmt(T, 1)}) = {solved.euler.blewUp ? "blew up" : fmt(eulerEnd, 4)}</Text>
            <Text style={[st.read, st.readIn]}>
              {solved.ref.exact ? "Exact" : "Reference (RK4, numerical)"}: y({fmt(T, 1)}) = {fmt(solved.refEnd, 4, { nan: "blew up" })}
            </Text>
            <Text style={[st.read, err1 > 0.05 * Math.max(1, Math.abs(solved.refEnd)) && st.flag]}>
              Error = {fmtSig(err1, 3, { nan: "none to measure" })}
            </Text>
            <Text style={st.read}>
              Halve Δt to {fmt(dt / 2, 3)}: error = {fmtSig(err2, 3, { nan: "none to measure" })} — {ratioText(err1, err2)}
            </Text>
            <Text style={st.read}>Euler is first order: halving Δt roughly halves the error.</Text>
          </>
        ) : (
          <Text style={st.read}>Fix the equation to see the solution.</Text>
        )}
      </View>

      <Text style={st.note}>
        Each Euler step is the linear approximation from Calculus 1, y(t + Δt) ≈ y(t) + y′(t)·Δt, with y′
        read from the equation. The slope field shows that slope everywhere at once; a true solution follows
        the segments smoothly, while Euler&apos;s straight steps cut corners and drift. Type your own equation
        with t and y, e.g. 0.5y or sin(t) − y.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

const webStatus = webOnly({ role: "status" as const });

function LegendKey({ color, label, dim }: { color: string; label: string; dim?: boolean }) {
  const st = useStyles();
  return (
    <View style={st.legendItem}>
      <View style={[st.legendSwatch, { backgroundColor: color, opacity: dim ? 0.6 : 1, height: dim ? 2 : 3 }]} />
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
  error: { ...widgetType.flag, color: colors.accent, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
