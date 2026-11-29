// Riemann sums — ported from the website's RiemannSumsWidget
// (RiemannSumsWidget.jsx, since deleted) onto react-native-svg: n rectangles
// (or trapezoids) approximate the area under f from a to b, and the error
// against a high-precision reference value shrinks as n grows — by half each
// time n doubles for left and right sums, by a quarter for midpoint and
// trapezoid.
//
// Before integrating, the interval is checked (the shared calculusModel's
// scanIntegrand): if f is unbounded or undefined anywhere on [a, b], the
// widget says the integral is improper instead of printing a number.
//
// Placed as `![caption](/widgets/riemann-sums)` (see ./index). The website
// draws this same component (frontend/src/components/widgets/native/), on
// react-native-web; what only a browser reads goes through ./webOnly.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { ClipPath, Defs, G, Polygon, Polyline, Rect } from "react-native-svg";

import { adaptiveSimpson, compile, PRESET_FUNCTIONS, riemannSum, scanIntegrand } from "@/shared/widgets/calculusModel";
import { fmt, fmtSig, linspace, polylines, robustRange, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { FIRST_ORDER, METHODS, shrinkText, sliderStepFor, windowFor, type RiemannMethod } from "./riemannSumsMath";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function RiemannSumsWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [text, setText] = useState("x^2");
  const [a, setA] = useState(0);
  const [b, setB] = useState(2);
  const [n, setN] = useState(10);
  const [method, setMethod] = useState<RiemannMethod>("left");
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("rsw");

  const compiled = useMemo(() => {
    try {
      const { fn } = compile(text);
      return { fn, error: null as string | null };
    } catch (err) {
      return { fn: null, error: err instanceof Error ? err.message : "Could not read that expression" };
    }
  }, [text]);

  const [wLo, wHi] = windowFor(text);
  const lo = clamp(a, wLo, wHi);
  const hi = clamp(b, wLo, wHi);
  const valid = !compiled.error && hi > lo && !!compiled.fn;
  const sliderStep = sliderStepFor(wLo, wHi);

  const scan = useMemo(() => (valid && compiled.fn ? scanIntegrand(compiled.fn, lo, hi) : null), [valid, compiled.fn, lo, hi]);
  const integrable = Boolean(scan?.ok);

  const result = useMemo(() => {
    if (!valid || !compiled.fn) return null;
    return riemannSum({ fn: compiled.fn, a: lo, b: hi, n, method });
  }, [valid, compiled.fn, lo, hi, n, method]);

  const doubled = useMemo(() => {
    if (!integrable || !compiled.fn) return null;
    return riemannSum({ fn: compiled.fn, a: lo, b: hi, n: 2 * n, method });
  }, [integrable, compiled.fn, lo, hi, n, method]);

  const reference = useMemo(() => {
    if (!integrable || !compiled.fn) return null;
    const value = adaptiveSimpson(compiled.fn, lo, hi, 1e-12);
    return Number.isFinite(value) ? value : null;
  }, [integrable, compiled.fn, lo, hi]);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 230 : 290;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 14, b: 32 };

  let curves: string[] = [];
  let x = (u: number) => u;
  let y = (v: number) => v;
  let xMin = 0;
  let xMax = 1;
  let yLo = -1;
  let yHi = 1;
  if (valid && compiled.fn) {
    const margin = (hi - lo) * 0.15 || 1;
    xMin = lo - margin;
    xMax = hi + margin;
    const pts = linspace(xMin, xMax, 321).map((u) => [u, compiled.fn!(u)] as [number, number]);
    [yLo, yHi] = robustRange(pts.map(([, v]) => v), { include: [0], padFrac: 0.15 });
    x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
    y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);
    curves = polylines(pts, x, y, yLo, yHi);
  }
  const yc = (v: number) => y(clamp(v, yLo - (yHi - yLo), yHi + (yHi - yLo)));

  const errN = integrable && reference !== null && result ? Math.abs(result.sum - reference) : null;
  const err2N = integrable && reference !== null && doubled ? Math.abs(doubled.sum - reference) : null;
  const methodLabel = METHODS.find((m) => m.key === method)?.label;

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Riemann sums approximating a definite integral"}>
      <Text style={st.title}>Riemann sums</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Function" {...webPresetGroup}>
        {PRESET_FUNCTIONS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => { setText(p.expr); setA(p.range[0]); setB(p.range[1]); }}
            style={[st.preset, p.expr === text && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: p.expr === text }}
            {...webPreset(p.expr === text)}
          >
            <Text style={[st.presetText, p.expr === text && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Which rule" {...webPresetGroup}>
        {METHODS.map((m) => (
          <Pressable
            key={m.key}
            onPress={() => setMethod(m.key)}
            style={[st.preset, m.key === method && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: m.key === method }}
            {...webPreset(m.key === method)}
          >
            <Text style={[st.presetText, m.key === method && st.presetTextOn]}>{m.label}</Text>
          </Pressable>
        ))}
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
        </View>
        <RangeSlider label="n panels" name="Number of rectangles n" value={n} min={1} max={200} step={1} valueLabel={String(n)} onChange={setN} />
        <RangeSlider label="From a" name="Lower bound a" value={lo} min={wLo} max={wHi} step={sliderStep} valueLabel={fmt(lo, 2)} onChange={setA} />
        <RangeSlider label="To b" name="Upper bound b" value={hi} min={wLo} max={wHi} step={sliderStep} valueLabel={fmt(hi, 2)} onChange={setB} />
      </View>

      {compiled.error ? <Text style={st.error} accessibilityRole="alert">Can&apos;t plot that: {compiled.error}</Text> : null}
      {!compiled.error && hi <= lo ? <Text style={st.error} accessibilityRole="alert">b must be greater than a.</Text> : null}
      {valid && scan && !scan.ok ? (
        <Text style={st.error} {...webOnly({ role: "status" as const })}>
          {scan.reason === "unbounded"
            ? <>Improper integral: f is unbounded on [{fmt(lo, 2)}, {fmt(hi, 2)}] (near x = {fmt(scan.at, 2)}) — this integral diverges or needs a limit.</>
            : <>f is not defined everywhere on [{fmt(lo, 2)}, {fmt(hi, 2)}] (for instance at x = {fmt(scan.at, 2)}), so there is no integral over this interval.</>}
        </Text>
      ) : null}

      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={valid ? `${n} ${method} panels under ${text} from ${fmt(lo, 2)} to ${fmt(hi, 2)}` : "No panels to show"}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          {valid && (
            <>
              <PlotAxes xDomain={[xMin, xMax]} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad}
                xCount={narrow ? 4 : 6} yCount={narrow ? 3 : 4} />
              <G clipPath={`url(#${clipId})`}>
                {result?.panels.map((p, i) => {
                  if (p.method === "trapezoid") {
                    if (!Number.isFinite(p.y0) || !Number.isFinite(p.y1)) return null;
                    const neg = (p.y0 + p.y1) / 2 < 0;
                    const pts = `${x(p.x0)},${y(0)} ${x(p.x0)},${yc(p.y0)} ${x(p.x1)},${yc(p.y1)} ${x(p.x1)},${y(0)}`;
                    return <Polygon key={i} points={pts} fill={neg ? alpha(colors.primary, 0.13) : alpha(colors.accent, 0.13)} stroke={neg ? colors.primary : colors.accent} strokeWidth={1} />;
                  }
                  if (!Number.isFinite(p.height)) return null;
                  const rx0 = x(p.x0);
                  const rx1 = x(p.x1);
                  const ry0 = y(0);
                  const ryh = yc(p.height);
                  const neg = p.height < 0;
                  return (
                    <Rect key={i}
                      x={Math.min(rx0, rx1)} y={Math.min(ry0, ryh)}
                      width={Math.abs(rx1 - rx0)} height={Math.abs(ryh - ry0)}
                      fill={neg ? alpha(colors.primary, 0.13) : alpha(colors.accent, 0.13)} stroke={neg ? colors.primary : colors.accent} strokeWidth={1} />
                  );
                })}
                {curves.map((pts, i) => <Polyline key={i} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
              </G>
            </>
          )}
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label={`f(x) = ${text}`} />
        <LegendKey color={colors.accent} label={`${methodLabel} ${method === "trapezoid" ? "rule" : "sum"}`} />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {valid && integrable && reference !== null && result ? (
          <>
            <Text style={[st.read, st.readOut]}>{methodLabel} sum, n = {n}: {fmt(result.sum, 6)}</Text>
            <Text style={st.read}>Reference value (numerical, 10 d.p.) = {fmt(reference, 10)}</Text>
            <Text style={[st.read, errN != null && errN > 0.01 && st.flag]}>Error |sum − reference| = {fmtSig(errN!, 3)}</Text>
            <Text style={st.read}>
              Error at 2n = {2 * n}: {fmtSig(err2N!, 3)} — {shrinkText(errN!, err2N!)}
            </Text>
            <Text style={st.read}>
              {FIRST_ORDER.has(method)
                ? "Left and right sums: error ∝ 1/n, so doubling n halves it (÷2)."
                : "Midpoint and trapezoid: error ∝ 1/n², so doubling n quarters it (÷4)."}
            </Text>
          </>
        ) : valid && scan && !scan.ok ? (
          <Text style={st.read}>No sum or reference value: the area here is not a finite number you can trust.</Text>
        ) : (
          <Text style={st.read}>Fix the inputs to see the sum.</Text>
        )}
      </View>

      <Text style={st.note}>
        Each panel is (b − a)/n wide. Left, right and midpoint sums use rectangles whose height is f at the
        panel&apos;s left edge, right edge or middle; the trapezoid rule joins f at both edges with a slanted
        top (it is the average of the left and right sums). As n grows every rule closes on the integral —
        double n and compare how fast each error falls.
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
  control: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  controlHead: { flexDirection: "row", justifyContent: "space-between" },
  controlLabel: { ...widgetType.label, color: colors.muted },
  input: { ...widgetType.input, padding: 8, minHeight: 36, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text },
  inputInvalid: { borderColor: colors.accent },
  error: { ...widgetType.flag, color: colors.accent, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
