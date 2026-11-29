// Taylor polynomials: the tangent line, and better — ported from the website's
// TaylorWidget (TaylorWidget.jsx, since deleted) onto react-native-svg. The
// reader picks f and a centre a, and raises the order n from 1 to 6, watching
// Pₙ hug f over a wider and wider stretch. Order 1 is the tangent line, and
// its error grows like (x − a)²: the readout divides the error by (x − a)² and
// finds f″(a)/2.
//
// The coefficients come from differentiating f symbolically n times (the
// shared calculusModel's differentiate, simplified as it goes) and
// evaluating at a, so they are exact.
//
// Placed as `![caption](/widgets/taylor-polynomial)` (see ./index).
import { useMemo, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect } from "react-native-svg";

import { derivativeChain, evaluate, parseExpression, taylorCoefficients, taylorEval } from "@/shared/widgets/calculusModel";
import { fmt, fmtSig, linspace, polylines, robustRange, superscript, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { aStepFor, clamp, MAX_ORDER, ORDER_NAMES, polynomialText, subscript, TAYLOR_PRESETS, TYPED, xStepFor } from "./taylorMath";
import { dragAndScroll, plotDragOnTheWeb, webOnly, webPreset, webPresetGroup } from "./webOnly";

type Chain = { chain: unknown[]; error: null } | { chain: null; error: string };

export function TaylorWidget({ caption, initialPreset = "exp" }: { caption?: string; initialPreset?: string }) {
  const colors = useColors();
  const st = useStyles();
  const start = TAYLOR_PRESETS.find((p) => p.key === initialPreset) || TAYLOR_PRESETS[0];
  const [presetKey, setPresetKey] = useState(start.key);
  const [text, setText] = useState(start.expr);
  const [a, setA] = useState(start.a);
  const [xEval, setXEval] = useState(start.x);
  const [order, setOrder] = useState(1);
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("tyw");

  const preset = TAYLOR_PRESETS.find((p) => p.key === presetKey && p.expr === text);
  const { window: [xMin, xMax], aRange } = preset || TYPED;
  const aPos = clamp(a, aRange[0], aRange[1]);
  const xPos = clamp(xEval, xMin, xMax);

  // f and its first seven derivatives (seven: the next term after P₆).
  const chain = useMemo<Chain>(() => {
    try {
      const ast = parseExpression(text);
      return { chain: derivativeChain(ast, MAX_ORDER + 1), error: null };
    } catch (err) {
      return { chain: null, error: err instanceof Error ? err.message : "Could not read that expression" };
    }
  }, [text]);

  // Cheap next to the symbolic differentiation chain.chain itself already
  // did (parseExpression + up to seven derivatives): no useMemo needed.
  const taylor = chain.chain ? taylorCoefficients(chain.chain, aPos, MAX_ORDER + 1) : null;
  const f = chain.chain ? (u: number) => evaluate(chain.chain![0], u) : null;

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 240 : 300;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 14, b: 32 };

  const usable = Boolean(f && taylor?.ok);
  const coeffs = taylor?.coeffs || [];
  const P = (u: number) => taylorEval(coeffs, aPos, u, order);

  const fPts = f ? linspace(xMin, xMax, 321).map((u) => [u, f(u)] as [number, number]) : [];
  const [yLo, yHi] = robustRange(fPts.map(([, v]) => v), { include: f ? [f(aPos)] : [] });
  const x = (u: number) => pad.l + ((u - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yLo) / (yHi - yLo)) * (H - pad.t - pad.b);
  const fLines = polylines(fPts, x, y, yLo, yHi);
  const pLines = usable ? polylines(linspace(xMin, xMax, 321).map((u) => [u, P(u)] as [number, number]), x, y, yLo, yHi) : [];

  const fx = f ? f(xPos) : NaN;
  const px = usable ? P(xPos) : NaN;
  const err = fx - px;
  const next = usable ? coeffs[order + 1] * (xPos - aPos) ** (order + 1) : NaN;
  const dx = xPos - aPos;
  const secondHalf = usable ? coeffs[2] : NaN;

  const dragTo = (locationX: number) => {
    const u = xMin + ((locationX - pad.l) / (W - pad.l - pad.r)) * (xMax - xMin);
    setXEval(Math.round(clamp(u, xMin, xMax) * 100) / 100);
  };
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const choose = (p: (typeof TAYLOR_PRESETS)[number]) => {
    setPresetKey(p.key);
    setText(p.expr);
    setA(p.a);
    setXEval(p.x);
  };

  const aStep = aStepFor(aRange);
  const xStep = xStepFor(xMin, xMax);

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Taylor polynomials"}>
      <Text style={st.title}>Taylor polynomials: the tangent line, and better</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Function" {...webPresetGroup}>
        {TAYLOR_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => choose(p)}
            style={[st.preset, Boolean(preset) && p.key === presetKey && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: Boolean(preset) && p.key === presetKey }}
            {...webPreset(Boolean(preset) && p.key === presetKey)}
          >
            <Text style={[st.presetText, Boolean(preset) && p.key === presetKey && st.presetTextOn]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.controls}>
        <View style={st.control}>
          <View style={st.controlHead}><Text style={st.controlLabel}>f(x) =</Text></View>
          <TextInput
            style={[st.input, chain.error ? st.inputInvalid : null]}
            value={text}
            onChangeText={setText}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            accessibilityLabel="f(x), typed as an expression in x"
            {...webOnly({ "aria-invalid": Boolean(chain.error) })}
          />
        </View>
        <RangeSlider label="Order n" value={order} min={1} max={MAX_ORDER} step={1} valueLabel={`${order} (${ORDER_NAMES[order]})`} onChange={setOrder} />
        <RangeSlider label="Centre a" value={aPos} min={aRange[0]} max={aRange[1]} step={aStep} valueLabel={fmt(aPos, 2)} onChange={setA} />
        <RangeSlider label="Evaluate at x" value={xPos} min={xMin} max={xMax} step={xStep} valueLabel={fmt(xPos, 2)} onChange={setXEval} />
      </View>

      {chain.error ? <Text style={st.error} accessibilityRole="alert">Can&apos;t use that: {chain.error}</Text> : null}
      {!chain.error && taylor && !taylor.ok ? (
        <Text style={st.error} {...webOnly({ role: "status" as const })}>
          f has no Taylor polynomial about a = {fmt(aPos, 2)}: its derivatives are undefined there. Move a.
        </Text>
      ) : null}

      <View style={[st.plotWrap, webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={`${text} and its order ${order} Taylor polynomial about ${fmt(aPos, 2)}`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={[xMin, xMax]} yDomain={[yLo, yHi]} x={x} y={y} W={W} H={H} pad={pad}
            xCount={narrow ? 4 : 6} yCount={narrow ? 4 : 5} />
          <G clipPath={`url(#${clipId})`}>
            {fLines.map((pts, i) => <Polyline key={`f${i}`} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
            {pLines.map((pts, i) => <Polyline key={`p${i}`} points={pts} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray="5 3" />)}
            {usable && Number.isFinite(fx) && Number.isFinite(px) && (
              <Line x1={x(xPos)} x2={x(xPos)} y1={y(fx)} y2={y(px)} stroke={colors.accent} strokeWidth={3} opacity={0.45} />
            )}
            <Line x1={x(xPos)} x2={x(xPos)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
            {f && Number.isFinite(f(aPos)) && <Circle cx={x(aPos)} cy={y(f(aPos))} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
            {Number.isFinite(fx) && <Circle cx={x(xPos)} cy={y(fx)} r={4} fill={colors.text} stroke={colors.card} strokeWidth={1.5} />}
            {Number.isFinite(px) && <Circle cx={x(xPos)} cy={y(px)} r={4} fill={colors.accent} stroke={colors.card} strokeWidth={1.5} />}
          </G>
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label="f(x)" />
        <LegendKey color={colors.accent} label={order === 1 ? "P₁: the tangent line" : `P${subscript(order)}(x)`} />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {usable ? (
          <>
            <Text style={[st.read, st.readOut]}>
              P{subscript(order)}(x) = {polynomialText(coeffs, aPos, order)}
            </Text>
            {order === 1 ? (
              <Text style={st.read}>Order 1 is the tangent line = the linear approximation f(a) + f′(a)(x − a)</Text>
            ) : null}
            <Text style={[st.read, st.readIn]}>f({fmt(xPos, 2)}) = {fmt(fx, 5)}</Text>
            <Text style={[st.read, st.readOut]}>P({fmt(xPos, 2)}) = {fmt(px, 5)}</Text>
            <Text style={st.read}>Error f − P = {fmtSig(err, 4)}</Text>
            <Text style={st.read}>Next term, c{subscript(order + 1)}(x − a){superscript(order + 1)} ≈ {fmtSig(next, 4)}</Text>
            {order === 1 && Math.abs(dx) > 1e-9 ? (
              <Text style={st.read}>Error ÷ (x − a)² = {fmtSig(err / (dx * dx), 4)}; f″(a)/2 = {fmtSig(secondHalf, 4)}</Text>
            ) : null}
          </>
        ) : (
          <Text style={st.read}>{chain.error ? "Fix the expression to see its Taylor polynomial." : "No polynomial about this centre."}</Text>
        )}
      </View>

      <Text style={st.note}>
        Pₙ matches f&apos;s value and its first n derivatives at a, so near a it is almost indistinguishable
        from f. Raise n and the good stretch widens; move x away from a and the error grows — for the tangent
        line, like (x − a)², which is why &quot;f(a + h) ≈ f(a) + f′(a)h&quot; is so good for small h. Drag
        across the plot to move x.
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
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
