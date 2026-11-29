// The Fundamental Theorem, demonstrated rather than stated — ported from the
// website's AreaFunctionWidget (AreaFunctionWidget.jsx, since deleted) onto
// react-native-svg and the core gesture responder system. The shaded area from
// a to x under f is A(x), plotted below. Two things are then measured,
// independently of each other, and set side by side:
//
// - the slope of A at x, worked out from the areas alone:
//   [A(x + δ) − A(x − δ)] / 2δ with δ = 0.001 — two integrals and a
//   subtraction, no f(x) anywhere in it (see areaFunctionMath.slopeOfArea);
// - f(x), the height of the curve.
//
// They agree, and that agreement is the theorem. The h slider shows why: the
// thin strip from x to x + h adds area A(x + h) − A(x), which is almost the
// rectangle f(x)·h, so (added area) ÷ h closes on f(x) as h shrinks.
//
// Placed as `![caption](/widgets/area-function)` (see ./index). The website
// draws this same component (frontend/src/components/widgets/native/), on
// react-native-web; what only a browser reads goes through ./webOnly.
import { useMemo, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polygon, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { areaUnder, compile, PRESET_FUNCTIONS } from "@/shared/widgets/calculusModel";
import { fmt, linspace, polylines, robustRange, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { StripPicture } from "./StripPicture";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { clamp, computeHere, DELTA, prettyRuleText, rangeFor } from "./areaFunctionMath";
import { AX_STEP, DEFAULTS, H_RANGE } from "./areaFunctionDefaults";
import { dragAndScroll, plotDragOnTheWeb, webOnly, webPreset, webPresetGroup } from "./webOnly";

type Compiled = { fn: (x: number) => number; error: null } | { fn: null; error: string };

export function AreaFunctionWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [text, setText] = useState(DEFAULTS.text);
  const [a, setA] = useState(DEFAULTS.a);
  const [xPos, setXPos] = useState(DEFAULTS.x);
  const [h, setH] = useState(DEFAULTS.h);
  const [width, onLayout] = useWidgetWidth();
  const clipF = useClipId("awf");
  const clipA = useClipId("awa");

  const compiled = useMemo<Compiled>(() => {
    try {
      const { fn } = compile(text);
      return { fn, error: null };
    } catch (err) {
      return { fn: null, error: err instanceof Error ? err.message : "Could not read that expression" };
    }
  }, [text]);
  const fn = compiled.error ? null : compiled.fn;

  const [rMin, rMax] = rangeFor(text);
  const aPos = clamp(a, rMin, rMax);
  const x = clamp(xPos, rMin, rMax);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 190 : 220;
  const pad = { l: narrow ? 42 : 50, r: 14, t: 10, b: 30 };

  // The whole A-curve: 121 integrals, so it depends only on f, the window
  // and a — dragging x must not recompute it.
  const curve = useMemo(() => {
    if (!fn) return null;
    const samples = linspace(rMin, rMax, 121);
    const fVals = linspace(rMin, rMax, 241).map((u) => [u, fn(u)] as [number, number]);
    const aVals = samples.map((u) => [u, areaUnder(fn, aPos, u)] as [number, number]);
    return { fVals, aVals };
  }, [fn, rMin, rMax, aPos]);

  // Everything at the reader's x: a handful of integrals.
  const here = useMemo(() => (fn ? computeHere(fn, aPos, x, h, rMin, rMax) : null), [fn, aPos, x, h, rMin, rMax]);

  let fLines: string[] = [];
  let aLines: string[] = [];
  let areaPath = "";
  let stripPath = "";
  let fx = (u: number) => u;
  let fy = (v: number) => v;
  let ay = (v: number) => v;
  let fLo = -1;
  let fHi = 1;
  let aLo = -1;
  let aHi = 1;

  if (curve && here && fn) {
    fx = (u: number) => pad.l + ((u - rMin) / (rMax - rMin)) * (W - pad.l - pad.r);
    [fLo, fHi] = robustRange(curve.fVals.map(([, v]) => v), { include: [0], padFrac: 0.15 });
    fy = (v: number) => H - pad.b - ((v - fLo) / (fHi - fLo)) * (H - pad.t - pad.b);
    fLines = polylines(curve.fVals, fx, fy, fLo, fHi);
    const fyc = (v: number) => fy(clamp(v, fLo - (fHi - fLo), fHi + (fHi - fLo)));

    const under = (from: number, to: number) => {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const pts = [lo, ...curve.fVals.map(([u]) => u).filter((u) => u > lo && u < hi), hi]
        .map((u) => [u, fn(u)] as [number, number])
        .filter(([, v]) => Number.isFinite(v));
      if (pts.length < 2) return "";
      const top = pts.map(([u, v]) => `${fx(u).toFixed(1)},${fyc(v).toFixed(1)}`).join(" ");
      return `${fx(pts[0][0]).toFixed(1)},${fy(0).toFixed(1)} ${top} ${fx(pts[pts.length - 1][0]).toFixed(1)},${fy(0).toFixed(1)}`;
    };
    areaPath = under(aPos, x);
    stripPath = under(x, x + h);

    [aLo, aHi] = robustRange(curve.aVals.map(([, v]) => v), { include: [0, here.Ax, here.Axh], padFrac: 0.15 });
    ay = (v: number) => H - pad.b - ((v - aLo) / (aHi - aLo)) * (H - pad.t - pad.b);
    aLines = polylines(curve.aVals, fx, ay, aLo, aHi);
  }

  const haveA = !!(here && Number.isFinite(here.Ax));
  const tangentA = haveA && here && Number.isFinite(here.slope)
    ? (() => {
        const span = (rMax - rMin) * 0.15;
        return { x1: fx(x - span), y1: ay(here.Ax - here.slope * span), x2: fx(x + span), y2: ay(here.Ax + here.slope * span) };
      })()
    : null;
  const agree = !!(here && Number.isFinite(here.slope) && Number.isFinite(here.fx) && Math.abs(here.slope - here.fx) < 5e-4);

  const dragTo = (locationX: number) => {
    if (!fn) return;
    const u = rMin + ((locationX - pad.l) / (W - pad.l - pad.r)) * (rMax - rMin);
    setXPos(Math.round(clamp(u, rMin, rMax) * 100) / 100);
  };
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => !!fn,
    // As before on a phone (a move takes the drag up again; the drag keeps
    // the gesture); in a browser the page's scroll ends it (./webOnly).
    onMoveShouldSetPanResponder: () => !!fn && dragAndScroll.onMoveShouldSetPanResponder(),
    onPanResponderTerminationRequest: dragAndScroll.onPanResponderTerminationRequest,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const clipRect = <Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} />;

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "The area function and the Fundamental Theorem"}>
      <Text style={st.title}>A(x): the area so far, and how fast it grows</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Function" {...webPresetGroup}>
        {PRESET_FUNCTIONS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => { setText(p.expr); setA(clamp(a, p.range[0], p.range[1])); setXPos(clamp(xPos, p.range[0], p.range[1])); }}
            style={[st.preset, p.expr === text && st.presetOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: p.expr === text }}
            {...webPreset(p.expr === text)}
          >
            <Text style={[st.presetText, p.expr === text && st.presetTextOn]}>{p.label}</Text>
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
        <RangeSlider label="Start, a" name="Start of the area, a" value={aPos} min={rMin} max={rMax} step={AX_STEP} valueLabel={fmt(aPos, 2)} onChange={setA} />
        <RangeSlider label="x" value={x} min={rMin} max={rMax} step={AX_STEP} valueLabel={fmt(x, 2)} onChange={setXPos} />
        <RangeSlider label="Strip width h" value={h} min={H_RANGE.min} max={H_RANGE.max} step={H_RANGE.step} valueLabel={fmt(h, 2)} onChange={setH} />
      </View>

      {compiled.error ? <Text style={st.error} accessibilityRole="alert">Can&apos;t plot that: {compiled.error}</Text> : null}

      <Text style={st.plotLabel}>f(x), shaded from a to x; the new strip from x to x + h in amber</Text>
      <View style={[st.plotWrap, !!fn && webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={compiled.error ? "No curve to show" : `${text}, shaded from ${fmt(aPos, 2)} to ${fmt(x, 2)}, with a strip of width ${fmt(h, 2)}`}>
          <Defs><ClipPath id={clipF}>{clipRect}</ClipPath></Defs>
          {curve && here && fn && (
            <>
              <PlotAxes xDomain={[rMin, rMax]} yDomain={[fLo, fHi]} x={fx} y={fy} W={W} H={H} pad={pad} xCount={narrow ? 4 : 6} yCount={3} />
              <G clipPath={`url(#${clipF})`}>
                {areaPath ? <Polygon points={areaPath} fill={alpha(colors.primary, 0.16)} /> : null}
                {stripPath ? <Polygon points={stripPath} fill={alpha(colors.accentFill, 0.6)} stroke={colors.accent} strokeWidth={1.5} /> : null}
                {Number.isFinite(here.fx) && (
                  <Rect x={fx(x)} width={Math.max(0, fx(x + h) - fx(x))} y={Math.min(fy(0), fy(here.fx))} height={Math.abs(fy(here.fx) - fy(0))}
                    fill="none" stroke={colors.accent} strokeWidth={1.2} strokeDasharray="3 3" />
                )}
                {fLines.map((pts, i) => <Polyline key={i} points={pts} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />)}
                <Line x1={fx(x)} x2={fx(x)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
                {Number.isFinite(here.fx) && <Circle cx={fx(x)} cy={fy(here.fx)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
              </G>
              {/* The strip named where it is drawn: a bracket just above its
                  top, the label above that, kept inside the plot at either edge. */}
              {stripPath ? (() => {
                const x1 = fx(x);
                const x2 = fx(x + h);
                const tops = [here.fx, fn(x + h)].filter(Number.isFinite);
                const top = tops.length ? fy(clamp(Math.max(...tops), fLo, fHi)) : pad.t + 30;
                const yb = Math.max(pad.t + 22, top - 10);
                const mid = clamp((x1 + x2) / 2, pad.l + 70, W - pad.r - 70);
                return (
                  <G>
                    <Line x1={x1} x2={x2} y1={yb} y2={yb} stroke={colors.accent} strokeWidth={1.5} />
                    <Line x1={x1} x2={x1} y1={yb - 4} y2={yb + 4} stroke={colors.accent} strokeWidth={1.5} />
                    <Line x1={x2} x2={x2} y1={yb - 4} y2={yb + 4} stroke={colors.accent} strokeWidth={1.5} />
                    <SvgText x={mid} y={yb - 8} textAnchor="middle" fontSize={12} fontWeight="600" fill={colors.accent}>width h = {fmt(h, 2)}</SvgText>
                    {Number.isFinite(here.strip) && (
                      <SvgText x={mid} y={Math.min(fy(0) - 8, Math.max(top + 30, (top + fy(0)) / 2 + 14))} textAnchor="middle" fontSize={12} fontWeight="600" fill={colors.accentDeep}>
                        strip area = {fmt(here.strip, 2)}
                      </SvgText>
                    )}
                  </G>
                );
              })() : null}
            </>
          )}
        </Svg>
      </View>

      <Text style={st.plotLabel}>A(x) = ∫ₐˣ f(t) dt, with its tangent at x (slope measured from the areas)</Text>
      <View style={st.plotWrap}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={compiled.error ? "No area function to show" : `A of x, with its measured slope at x = ${fmt(x, 2)}`}>
          <Defs><ClipPath id={clipA}>{clipRect}</ClipPath></Defs>
          {curve && here && (
            <>
              <PlotAxes xDomain={[rMin, rMax]} yDomain={[aLo, aHi]} x={fx} y={ay} W={W} H={H} pad={pad} xCount={narrow ? 4 : 6} yCount={3} />
              <G clipPath={`url(#${clipA})`}>
                {aLines.map((pts, i) => <Polyline key={i} points={pts} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />)}
                {tangentA && <Line x1={tangentA.x1} y1={tangentA.y1} x2={tangentA.x2} y2={tangentA.y2} stroke={colors.text} strokeWidth={1.6} />}
                {haveA && Number.isFinite(here.Axh) && (
                  <>
                    {/* The strip's area is how far A rises from x to x + h. */}
                    <Line x1={fx(x)} y1={ay(here.Ax)} x2={fx(x + h)} y2={ay(here.Ax)} stroke={colors.muted} strokeWidth={1.2} strokeDasharray="3 3" />
                    <Line x1={fx(x + h)} y1={ay(here.Ax)} x2={fx(x + h)} y2={ay(here.Axh)} stroke={colors.accent} strokeWidth={2.5} />
                    <Circle cx={fx(x + h)} cy={ay(here.Axh)} r={4} fill={colors.text} stroke={colors.card} strokeWidth={1.5} />
                  </>
                )}
                {haveA && <Circle cx={fx(x)} cy={ay(here.Ax)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />}
              </G>
            </>
          )}
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label="f(x)" />
        <LegendKey color={colors.accent} label="A(x)" />
        <LegendKey color={colors.text} label="tangent to A" />
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {here ? (
          <>
            <Text style={st.workHead}>The working, with the numbers on screen</Text>
            <Text style={st.workStep}>
              <Text style={st.b}>1. Height of the curve at x. </Text>
              rule y = {prettyRuleText(text)}, so f({fmt(x, 2)}) = {prettyRuleText(text.replace(/\bx\b/g, `(${fmt(x, 2)})`))} = <Text style={st.b}>{fmt(here.fx, 4)}</Text>
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>2. Area so far. </Text>
              A({fmt(x, 2)}) = shaded area from a = {fmt(aPos, 2)} to x = {fmt(x, 2)}, added up in thin strips = <Text style={st.b}>{fmt(here.Ax, 4)}</Text>
            </Text>
            {Math.abs(x - aPos) > 1e-9 && here.strips4.rows.length === 4 && (
              <View style={st.workStepSub}>
                <Text style={st.workStep}>
                  <Text style={st.b}>How the area is added up. </Text>
                  Cut the stretch from {fmt(aPos, 2)} to {fmt(x, 2)} into 4 strips, each {fmt(here.strips4.w, 4)} wide, and give each the height of the curve at its middle:
                </Text>
                <View style={st.workLines}>
                  {here.strips4.rows.map((r, i) => (
                    <Text style={st.workLine} key={r.from}>
                      Strip {i + 1}, {fmt(r.from, 2)} to {fmt(r.to, 2)}: middle {fmt(r.mid, 4)}, height {prettyRuleText(text.replace(/\bx\b/g, `(${fmt(r.mid, 4)})`))} = {fmt(r.height, 4)}, area {fmt(r.height, 4)} × {fmt(here.strips4.w, 4)} = <Text style={st.b}>{fmt(r.area, 5)}</Text>
                    </Text>
                  ))}
                  <Text style={st.workLine}>
                    Total = {here.strips4.rows.map((r) => fmt(r.area, 5)).join(" + ")} = <Text style={st.b}>{fmt(here.strips4.total, 5)}</Text>
                  </Text>
                </View>
                {fn && <StripPicture fn={fn} a={aPos} x={x} rows={here.strips4.rows} width={W} />}
                <Text style={st.workLineNote}>
                  The four rectangles, numbered as listed. Each is as tall as the curve at its middle (the dot); the bits of rectangle above the curve and the gaps below it nearly cancel.
                </Text>
                <Text style={st.workLine}>
                  More and thinner strips:{" "}
                  {here.moreStrips.map((m) => `${m.n} strips = ${fmt(m.total, 4)}`).join("; ")}; closing on <Text style={st.b}>{fmt(here.Ax, 4)}</Text>, the area A({fmt(x, 2)}).
                </Text>
              </View>
            )}
            <Text style={st.workStep}>
              <Text style={st.b}>3. Area one step further. </Text>
              A(x + h) = A({fmt(x, 2)} + {fmt(h, 2)}) = A({fmt(x + h, 2)}) = <Text style={st.b}>{fmt(here.Axh, 4)}</Text>
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>4. Compare the two totals: the strip. </Text>
              A({fmt(x + h, 2)}) − A({fmt(x, 2)}) = {fmt(here.Axh, 4)} − {fmt(here.Ax, 4)} = <Text style={st.b}>{fmt(here.strip, 4)}</Text>
              {" "}(the orange strip: width h = {fmt(h, 2)}, area {fmt(here.strip, 4)})
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>5. The strip = a rectangle + a triangle on top. </Text>
              Rectangle = height at x × width = {fmt(here.fx, 4)} × {fmt(h, 2)} = <Text style={st.b}>{fmt(here.rect, 4)}</Text>.
              {" "}Triangle-like cap = strip − rectangle = {fmt(here.strip, 4)} − {fmt(here.rect, 4)} = <Text style={st.b}>{fmt(here.strip - here.rect, 4)}</Text>
              {Number.isFinite(here.fxh) && (
                <> (as a true triangle, ½ × {fmt(h, 2)} × ({fmt(here.fxh, 4)} − {fmt(here.fx, 4)}) = {fmt(0.5 * h * (here.fxh - here.fx), 4)})</>
              )}
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>6. Area added per unit step. </Text>
              strip ÷ h = {fmt(here.strip, 4)} ÷ {fmt(h, 2)} = <Text style={st.b}>{fmt(here.ratio, 4)}</Text>
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>7. Make the step narrower. </Text>
              Each narrower step gives a new, thinner strip: work out its area first, then divide by the step.
              <View style={st.workLines}>
                {here.shrink.map(({ step, Aend, whole, ratio, rect, cap }) => {
                  const d = step < 0.01 ? 7 : step < 0.1 ? 6 : 4;
                  return (
                    <Text style={st.workLine} key={step}>
                      <Text style={st.b}>h = {fmt(step, 3)}. </Text>
                      Strip = A({fmt(x + step, 3)}) − A({fmt(x, 2)}) = {fmt(Aend, d)} − {fmt(here.Ax, d)} = {fmt(whole, d)}
                      {" "}(rectangle {fmt(here.fx, 4)} × {fmt(step, 3)} = {fmt(here.fx * step, d)}, triangle {fmt(whole - here.fx * step, d)}).
                      {" "}Divide by h: {fmt(whole, d)} ÷ {fmt(step, 3)} = <Text style={st.b}>{fmt(ratio, 4)}</Text> = rectangle part {fmt(rect, 4)} + triangle part {fmt(cap, 4)}.
                    </Text>
                  );
                })}
                <Text style={st.workLine}>
                  <Text style={st.b}>h → 0. </Text>
                  The rectangle part stays {fmt(here.fx, 4)}; the triangle part shrinks to 0; strip ÷ h = <Text style={st.b}>{fmt(here.fx, 4)}</Text>, the height of the curve at x.
                </Text>
              </View>
            </Text>
            <Text style={st.workStep}>
              <Text style={st.b}>The two circles on the lower graph. </Text>
              Open circle = total at x = ({fmt(x, 2)}, {fmt(here.Ax, 4)}); small dot = total at x + h = ({fmt(x + h, 2)}, {fmt(here.Axh, 4)}).
              {" "}Rise ÷ step between them = {fmt(here.strip, 4)} ÷ {fmt(h, 2)} = <Text style={st.b}>{fmt(here.ratio, 4)}</Text>; shrink h and the dot slides onto the circle.
            </Text>
            <View style={st.workKey}>
              <Text style={st.workStep}><Text style={st.b}>8. How steep is the brown line at x? Worked out from totals only.</Text></Text>
              <View style={st.workLines}>
                <Text style={st.workLine}>
                  Steepness is rise ÷ run. The brown line curves, so look at a run so short that, over it, the line is as good as straight: {fmt(DELTA, 3)} on either side of x.
                </Text>
                <Text style={st.workLine}>Total just before x: A({fmt(x - DELTA, 3)}) = {fmt(here.Aminus, 6)}</Text>
                <Text style={st.workLine}>Total just after x: A({fmt(x + DELTA, 3)}) = {fmt(here.Aplus, 6)}</Text>
                <Text style={st.workLine}>Rise = {fmt(here.Aplus, 6)} − {fmt(here.Aminus, 6)} = {fmt(here.Aplus - here.Aminus, 6)}</Text>
                <Text style={st.workLine}>Run = {fmt(x + DELTA, 3)} − {fmt(x - DELTA, 3)} = {fmt(2 * DELTA, 3)}</Text>
                <Text style={st.workLine}>
                  Steepness = rise ÷ run = {fmt(here.Aplus - here.Aminus, 6)} ÷ {fmt(2 * DELTA, 3)} = <Text style={st.b}>{fmt(here.slope, 4)}</Text>
                </Text>
                <Text style={st.workLine}>
                  That is the slope of the black tangent line touching the brown line at the open circle. Only two totals, two areas, went into it: the height of the blue curve was never used.
                </Text>
              </View>
            </View>
            <View style={[st.workKey, agree && st.workFlag]}>
              <Text style={st.workStep}><Text style={st.b}>9. Compare two numbers that were found in completely different ways.</Text></Text>
              <View style={st.workLines}>
                <Text style={st.workLine}>Steepness of the brown line at x (step 8, from areas) = <Text style={st.b}>{fmt(here.slope, 4)}</Text></Text>
                <Text style={st.workLine}>Height of the blue curve at x (step 1, from the rule y = {prettyRuleText(text)}) = <Text style={st.b}>{fmt(here.fx, 4)}</Text></Text>
                <Text style={st.workLine}>{agree ? "They are the same." : "They differ here only by rounding."} And not just at this x:</Text>
                {here.elsewhere.map(({ u, slope, height }) => (
                  <Text style={st.workLine} key={u}>
                    at x = {fmt(u, 2)}: steepness of the brown line = {fmt(slope, 4)}, height of the curve = {prettyRuleText(text.replace(/\bx\b/g, `(${fmt(u, 2)})`))} = {fmt(height, 4)}
                  </Text>
                ))}
                <Text style={st.workLine}>
                  Everywhere, how steeply the running total climbs equals how high the curve is. Written A′(x) = f(x), this is the Fundamental Theorem of Calculus.
                </Text>
              </View>
            </View>
          </>
        ) : (
          <Text style={st.read}>Fix the expression to see the area function.</Text>
        )}
      </View>

      <Text style={st.note}>
        Drag x, or use its slider. The slope of A is computed only from areas — [A(x + 0.001) − A(x − 0.001)] ÷ 0.002 —
        yet it comes out equal to f(x). The amber strip shows why: moving from x to x + h adds a strip of area
        almost exactly f(x) tall and h wide, so the area grows at the rate f(x). That is A′(x) = f(x), the
        Fundamental Theorem of Calculus.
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
  plotLabel: { ...widgetType.plotLabel, color: colors.muted },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 18, height: 3, borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 6 },
  workHead: { ...widgetType.workHead, color: colors.text },
  workStep: { ...widgetType.work, color: colors.text },
  b: { fontWeight: "600" },
  workStepSub: { marginLeft: 12, gap: 4 },
  workLines: { gap: 3, marginLeft: 12, marginTop: 4 },
  workLine: { ...widgetType.read, color: colors.text },
  workLineNote: { marginLeft: 12, ...widgetType.workNote, color: colors.muted },
  workKey: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 10, gap: 4 },
  workFlag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
  read: { fontSize: widgetType.work.fontSize, color: colors.text },
}));
