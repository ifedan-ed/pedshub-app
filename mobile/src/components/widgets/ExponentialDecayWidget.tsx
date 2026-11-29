// Drug levels over time: first-order elimination, dC/dt = input/V − kC, with
// three kinds of input. Ported from the website's ExponentialDecayWidget
// (ExponentialDecayWidget.jsx, since deleted) onto react-native-svg.
//
// - Repeated IV bolus (the default): each dose adds D/V and decays on its own
//   exponential; the doses add up (superposition) and the sawtooth climbs to
//   a steady state between Css,max and Css,min — reached, whatever the dose,
//   after about 4–5 half-lives, because the share reached is 1 − e^(−kt).
// - IV infusion: C rises as (R₀/CL)(1 − e^(−kt)) toward Css = R₀/CL, and
//   decays once the infusion stops.
// - Oral: absorption at rate kₐ (the Bateman function), with its t_max.
//
// Toggles show the steady-state band, a loading dose (steady state from the
// first dose), a semi-log scale (on which decay is a straight line of slope
// −k), and a two-level calculator: k = ln(C₁/C₂)/(t₂ − t₁).
//
// The arithmetic (kFromHalfLife, accumulationFactor, concentrationAt,
// steadyState, the AUCs, kFromTwoLevels, curveSamples, …) is pkModel.js
// (src/shared/widgets, which the website runs too); everything the widget
// derives from the controls before drawing (tEnd, the dosing count, the shaded
// interval, the default reading time, the y-axis's log floor, …) is this
// widget's own ./exponentialDecayMath, lifted and checked against the real
// component body by tests/widgets-exponential-decay.test.cjs.
//
// Placed as `![caption](/widgets/exponential-decay)` (the default), or by
// the sibling widgets that open it differently: ./RepeatedDosingWidget,
// ./IvInfusionWidget, ./OralAbsorptionWidget, ./SemiLogDecayWidget.
//
// The website draws this same component (on react-native-web); what only a
// browser reads goes through ./webOnly, so the phone is unchanged.
import { useMemo, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, Polygon, Polyline, Rect, Text as SvgText } from "react-native-svg";

import {
  doseTimes, fractionOfSteadyState, kFromHalfLife, loadingDose, type DoseMode,
} from "@/shared/widgets/pkModel";
import { fmt, useClipId } from "@/shared/widgets/plotHelpers";
import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { PlotAxes } from "./PlotAxes";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { clamp, deriveState, logTicks, MAX_DOSES, MODES, yDomainInfo } from "./exponentialDecayMath";
import { dragAndScroll, plotDragOnTheWeb, webNumberBox, webNumberText, webOnly, webPreset, webPresetGroup } from "./webOnly";

// In a browser the four level boxes sit two to a row on a phone-width
// page, as on the site's own widget (its .aw-level-grid); the phone's own
// layout, one to a row there, is unchanged.
const levelOnTheWeb = webOnly({ flexBasis: 120, minWidth: 120 });

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const st = useStyles();
  return (
    <View style={[st.control, levelOnTheWeb]}>
      <View style={st.controlHead}><Text style={st.controlLabel}>{label}</Text></View>
      <TextInput style={st.input} keyboardType="decimal-pad" value={value} onChangeText={(typed) => onChange(webNumberText(typed))}
        accessibilityLabel={label} {...webNumberBox(value, {}, onChange)} />
    </View>
  );
}

export function ExponentialDecayWidget({
  caption,
  initialMode = "bolus" as DoseMode,
  initialDose = 100,
  initialHalfLife = 6,
  initialTau = 8,
  initialCount = 4,
  initialKeepDosing = false,
  initialBand = false,
  initialLoading = false,
  initialLog = false,
  initialTwoLevels = false,
}: {
  caption?: string;
  initialMode?: DoseMode;
  initialDose?: number;
  initialHalfLife?: number;
  initialTau?: number;
  initialCount?: number;
  initialKeepDosing?: boolean;
  initialBand?: boolean;
  initialLoading?: boolean;
  initialLog?: boolean;
  initialTwoLevels?: boolean;
}) {
  const colors = useColors();
  const st = useStyles();
  const [mode, setMode] = useState<DoseMode>(initialMode);
  const [dose, setDose] = useState(initialDose);
  const [V, setV] = useState(10);
  const [elim, setElim] = useState<"halflife" | "cl">("halflife");
  const [halfLife, setHalfLife] = useState(initialHalfLife);
  const [cl, setCl] = useState(Number((kFromHalfLife(initialHalfLife) * 10).toFixed(2)));
  const [tau, setTau] = useState(initialTau);
  const [count, setCount] = useState(initialCount);
  const [keepDosing, setKeepDosing] = useState(initialKeepDosing);
  const [ka, setKa] = useState(1);
  const [F, setF] = useState(0.8);
  const [rate, setRate] = useState(20);
  const [infusionHours, setInfusionHours] = useState(36);
  const [loading, setLoading] = useState(initialLoading);
  const [logScale, setLogScale] = useState(initialLog);
  const [band, setBand] = useState(initialBand);
  const [twoLevels, setTwoLevels] = useState(initialTwoLevels);
  const [levels, setLevels] = useState({ c1: "8", t1: "1", c2: "2", t2: "7" });
  const [more, setMore] = useState(false);
  const [readT, setReadT] = useState<number | null>(null); // null: follow the default reading time
  const [width, onLayout] = useWidgetWidth();
  const clipId = useClipId("edw");

  const state = useMemo(
    () => deriveState({ mode, dose, V, elim, halfLife, cl, tau, count, keepDosing, ka, F, rate, infusionHours, loading, twoLevels, levels, readT }),
    [mode, dose, V, elim, halfLife, cl, tau, count, keepDosing, ka, F, rate, infusionHours, loading, twoLevels, levels, readT],
  );
  const {
    k, tHalf, CL, repeated, single, twoLv, tEnd, doseCount, p, pts, ss, shaded, shadedAuc, ssAuc, oneDoseAuc,
    t, cAtT, lastDose, dosingNow, R, tPeak,
  } = state;

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 250 : 300;
  const pad = { l: narrow ? 50 : 58, r: 14, t: 16, b: 36 };

  const { floor, yDomain } = yDomainInfo(pts, ss, twoLv, band, logScale);
  const toY = logScale ? (c: number) => Math.log10(Math.max(c, floor)) : (c: number) => c;
  const x = (u: number) => pad.l + (u / tEnd) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yDomain[0]) / (yDomain[1] - yDomain[0])) * (H - pad.t - pad.b);
  const yc = (c: number) => y(toY(c));

  const curve = pts.map(([u, c]) => `${x(u).toFixed(1)},${yc(c).toFixed(1)}`).join(" ");
  const shadePts = pts.filter(([u]) => u >= shaded.t0 - 1e-9 && u <= shaded.t1 - 1e-7);
  const shadePoly = shadePts.length > 1
    ? `${x(shadePts[0][0]).toFixed(1)},${y(yDomain[0]).toFixed(1)} ${shadePts.map(([u, c]) => `${x(u).toFixed(1)},${yc(c).toFixed(1)}`).join(" ")} ${x(shadePts[shadePts.length - 1][0]).toFixed(1)},${y(yDomain[0]).toFixed(1)}`
    : "";
  const doses = repeated ? doseTimes(tau, doseCount) : [];

  const dragTo = (locationX: number) => setReadT(clamp(((locationX - pad.l) / (W - pad.l - pad.r)) * tEnd, 0, tEnd));
  const plotResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => dragTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => dragTo(e.nativeEvent.locationX),
  });

  const setLevel = (key: keyof typeof levels) => (value: string) => setLevels((prev) => ({ ...prev, [key]: value }));
  const switchElim = (next: "halflife" | "cl") => {
    if (next === elim) return;
    if (next === "cl") setCl(Number((k * V).toFixed(2)));
    else setHalfLife(clamp(Math.round(((Math.LN2 * V) / cl) * 2) / 2, 0.5, 72));
    setElim(next);
  };

  const yLabel = logScale ? "Concentration, log scale (mg/L)" : "Concentration (mg/L)";

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Drug levels over time"}>
      <Text style={st.title}>Drug levels: dosing, decay and steady state</Text>

      {/* In a browser every one of these rows is a group of toggle buttons,
          each saying whether it is on (aria-pressed), as on the site's own
          widget (./webOnly). */}
      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="How the drug is given" {...webPresetGroup}>
        {MODES.map((m) => (
          <Pressable key={m.key} onPress={() => { setMode(m.key); setReadT(null); }}
            style={[st.preset, m.key === mode && st.presetOn]} accessibilityRole="radio" accessibilityState={{ selected: m.key === mode }}
            {...webPreset(m.key === mode)}>
            <Text style={[st.presetText, m.key === mode && st.presetTextOn]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="What to show" {...webPresetGroup}>
        <Pressable onPress={() => setLogScale(!logScale)} style={[st.preset, logScale && st.presetOn]} accessibilityState={{ selected: logScale }} {...webPreset(logScale)}>
          <Text style={[st.presetText, logScale && st.presetTextOn]}>Log scale</Text>
        </Pressable>
        <Pressable onPress={() => setBand(!band)} style={[st.preset, band && st.presetOn]} accessibilityState={{ selected: band }} {...webPreset(band)}>
          <Text style={[st.presetText, band && st.presetTextOn]}>Steady-state band</Text>
        </Pressable>
        <Pressable onPress={() => setLoading(!loading)} style={[st.preset, loading && st.presetOn]} accessibilityState={{ selected: loading }} {...webPreset(loading)}>
          <Text style={[st.presetText, loading && st.presetTextOn]}>Loading dose</Text>
        </Pressable>
        {repeated ? (
          <Pressable onPress={() => { setKeepDosing(!keepDosing); setReadT(null); }} style={[st.preset, keepDosing && st.presetOn]} accessibilityState={{ selected: keepDosing }} {...webPreset(keepDosing)}>
            <Text style={[st.presetText, keepDosing && st.presetTextOn]}>Keep dosing</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => setTwoLevels(!twoLevels)} style={[st.preset, twoLevels && st.presetOn]} accessibilityState={{ selected: twoLevels }} {...webPreset(twoLevels)}>
          <Text style={[st.presetText, twoLevels && st.presetTextOn]}>k from two levels</Text>
        </Pressable>
      </View>

      {/* name: what the site's own widget called each slider, for a screen reader in a browser. */}
      <View style={st.controls}>
        {repeated ? (
          <RangeSlider label="Dose" name="Dose, mg" value={dose} min={10} max={1000} step={10} valueLabel={`${dose} mg`} onChange={setDose} />
        ) : (
          <RangeSlider label="Infusion rate R₀" name="Infusion rate, mg per hour" value={rate} min={1} max={200} step={1} valueLabel={`${rate} mg/h`} onChange={setRate} />
        )}
        {elim === "halflife" ? (
          <RangeSlider label="Half-life t½" name="Half-life, hours" value={halfLife} min={0.5} max={72} step={0.5} valueLabel={`${fmt(halfLife, 1)} h`} onChange={setHalfLife} />
        ) : (
          <RangeSlider label="Clearance CL" name="Clearance, litres per hour" value={cl} min={0.1} max={50} step={0.1} valueLabel={`${fmt(cl, 1)} L/h`} onChange={setCl} />
        )}
        {repeated ? (
          <RangeSlider label="Dosing interval τ" name="Dosing interval, hours" value={tau} min={1} max={48} step={1} valueLabel={`${tau} h`} onChange={(v) => { setTau(v); setReadT(null); }} />
        ) : null}
        {repeated && !keepDosing ? (
          <RangeSlider label="Number of doses" value={count} min={1} max={MAX_DOSES} step={1} valueLabel={String(count)} onChange={(v) => { setCount(v); setReadT(null); }} />
        ) : null}
        {!repeated ? (
          <RangeSlider label="Infusion runs for" name="Infusion duration, hours" value={infusionHours} min={1} max={120} step={1} valueLabel={`${infusionHours} h`} onChange={(v) => { setInfusionHours(v); setReadT(null); }} />
        ) : null}
        <RangeSlider label="Read the level at" name="Time to read the concentration" value={t} min={0} max={tEnd} step={tEnd / 400} valueLabel={`${fmt(t, 1)} h`} onChange={setReadT} />
      </View>

      <View style={st.presets}>
        <Pressable onPress={() => setMore(!more)} style={st.preset} accessibilityState={{ expanded: more }}
          {...webOnly({ role: "button" as const, "aria-expanded": more })}>
          <Text style={st.presetText}>{more ? "Fewer settings" : "More settings"}</Text>
        </Pressable>
      </View>
      {more ? (
        <View style={st.controls}>
          <RangeSlider label="Volume of distribution V" name="Volume of distribution, litres" value={V} min={1} max={100} step={1} valueLabel={`${V} L`} onChange={setV} />
          <View style={st.control}>
            <View style={st.controlHead}><Text style={st.controlLabel}>Elimination entered as</Text></View>
            <View style={st.presetsTight} accessibilityRole="radiogroup" accessibilityLabel="Elimination entered as" {...webPresetGroup}>
              <Pressable onPress={() => switchElim("halflife")} style={[st.preset, elim === "halflife" && st.presetOn]} accessibilityState={{ selected: elim === "halflife" }} {...webPreset(elim === "halflife")}>
                <Text style={[st.presetText, elim === "halflife" && st.presetTextOn]}>Half-life</Text>
              </Pressable>
              <Pressable onPress={() => switchElim("cl")} style={[st.preset, elim === "cl" && st.presetOn]} accessibilityState={{ selected: elim === "cl" }} {...webPreset(elim === "cl")}>
                <Text style={[st.presetText, elim === "cl" && st.presetTextOn]}>Clearance</Text>
              </Pressable>
            </View>
          </View>
          {mode === "oral" ? <RangeSlider label="Absorption rate kₐ" name="Absorption rate constant, per hour" value={ka} min={0.05} max={5} step={0.05} valueLabel={`${fmt(ka, 2)} /h`} onChange={setKa} /> : null}
          {mode === "oral" ? <RangeSlider label="Bioavailability F" value={F} min={0.1} max={1} step={0.05} valueLabel={fmt(F, 2)} onChange={setF} /> : null}
        </View>
      ) : null}

      {twoLevels ? (
        <View style={st.levels}>
          <Text style={st.plotLabel}>Two measured levels on the falling part of the curve</Text>
          <View style={st.levelGrid}>
            <NumberField label="C₁ (mg/L)" value={levels.c1} onChange={setLevel("c1")} />
            <NumberField label="at t₁ (h)" value={levels.t1} onChange={setLevel("t1")} />
            <NumberField label="C₂ (mg/L)" value={levels.c2} onChange={setLevel("c2")} />
            <NumberField label="at t₂ (h)" value={levels.t2} onChange={setLevel("t2")} />
          </View>
          {twoLv && "error" in twoLv ? <Text style={st.error} accessibilityRole="alert">{twoLv.error}</Text> : null}
        </View>
      ) : null}

      <View style={[st.plotWrap, webOnly(plotDragOnTheWeb)]} onLayout={onLayout} {...plotResponder.panHandlers}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel={`Concentration over ${fmt(tEnd, 0)} hours, ${mode === "infusion" ? "by infusion" : `${doseCount} dose${doseCount === 1 ? "" : "s"} every ${tau} hours`}`}>
          <Defs><ClipPath id={clipId}><Rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} /></ClipPath></Defs>
          <PlotAxes xDomain={[0, tEnd]} yDomain={yDomain} x={x} y={y} W={W} H={H} pad={pad}
            xCount={narrow ? 4 : 6} yCount={narrow ? 3 : 4} yTickList={logScale ? logTicks(yDomain[0], yDomain[1]) : null} />
          <G clipPath={`url(#${clipId})`}>
            {band && repeated ? (
              <Rect x={pad.l} width={W - pad.l - pad.r} y={yc(ss.max)} height={Math.max(1, yc(ss.min) - yc(ss.max))} fill={alpha(colors.teal, 0.12)} />
            ) : null}
            {band ? (
              <>
                <Line x1={pad.l} x2={W - pad.r} y1={yc(ss.max)} y2={yc(ss.max)} stroke={colors.teal} strokeWidth={1.2} strokeDasharray="5 4" />
                {repeated ? <Line x1={pad.l} x2={W - pad.r} y1={yc(ss.min)} y2={yc(ss.min)} stroke={colors.teal} strokeWidth={1.2} strokeDasharray="5 4" /> : null}
              </>
            ) : null}
            {/* Area on a log axis is not AUC, so the shading is a linear-scale thing. */}
            {shadePoly && !logScale ? <Polygon points={shadePoly} fill={alpha(colors.primary, 0.16)} /> : null}
            <Polyline points={curve} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />
            {doses.map((tn) => <Line key={tn} x1={x(tn)} x2={x(tn)} y1={H - pad.b} y2={H - pad.b - 7} stroke={colors.muted} strokeWidth={1} />)}
            {mode === "oral" && tPeak <= tEnd ? (
              <Line x1={x(tPeak)} x2={x(tPeak)} y1={pad.t + 14} y2={H - pad.b} stroke={colors.muted} strokeWidth={1.2} strokeDasharray="3 3" />
            ) : null}
            {twoLevels && twoLv && !("error" in twoLv) ? (
              <>
                <Line x1={x(0)} y1={yc(twoLv.c0)} x2={x(tEnd)} y2={yc(twoLv.c0 * Math.exp(-twoLv.k * tEnd))} stroke={colors.accent} strokeWidth={1.5} strokeDasharray="6 4" />
                <Rect x={x(Number(levels.t1)) - 5} y={yc(Number(levels.c1)) - 5} width={10} height={10} fill={colors.accent} stroke={colors.card} strokeWidth={1.5} />
                <Rect x={x(Number(levels.t2)) - 5} y={yc(Number(levels.c2)) - 5} width={10} height={10} fill={colors.accent} stroke={colors.card} strokeWidth={1.5} />
              </>
            ) : null}
            <Line x1={x(t)} x2={x(t)} y1={yc(cAtT)} y2={H - pad.b} stroke={colors.muted} strokeWidth={1} strokeDasharray="2 4" />
            <Circle cx={x(t)} cy={yc(cAtT)} r={6} fill={colors.card} stroke={colors.text} strokeWidth={2.5} />
          </G>
          {band ? (
            <>
              <SvgText x={W - pad.r - 4} y={yc(ss.max) - 4} textAnchor="end" fontSize={12} fontWeight="600" fill={colors.teal}>
                {repeated ? "Css,max" : "Css = R₀/CL"}
              </SvgText>
              {repeated ? (
                <SvgText x={W - pad.r - 4} y={yc(ss.min) + 14} textAnchor="end" fontSize={12} fontWeight="600" fill={colors.teal}>Css,min</SvgText>
              ) : null}
            </>
          ) : null}
          {mode === "oral" && tPeak <= tEnd ? (
            <SvgText x={x(tPeak) + 4} y={pad.t + 10} fontSize={12} fill={colors.primary}>t_max</SvgText>
          ) : null}
          <SvgText x={(pad.l + W - pad.r) / 2} y={H - 3} textAnchor="middle" fontSize={12} fill={colors.muted}>Time (h)</SvgText>
          <SvgText x={12} y={(H - pad.b + pad.t) / 2} textAnchor="middle" fontSize={12} fill={colors.muted}
            transform={`rotate(-90 12 ${(H - pad.b + pad.t) / 2})`}>{narrow ? (logScale ? "mg/L (log)" : "mg/L") : yLabel}</SvgText>
        </Svg>
      </View>

      <View style={st.legend}>
        <LegendKey color={colors.primary} label="C(t)" />
        {!logScale ? <LegendKey color={alpha(colors.primary, 0.3)} shape="block" label={repeated && !single ? "AUC over one dosing interval" : "AUC"} /> : null}
        {band ? <LegendKey color={alpha(colors.teal, 0.18)} shape="block" label="steady state" /> : null}
        {twoLevels ? <LegendKey color={colors.accent} shape="point" label="measured levels" /> : null}
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={st.read}>k = {fmt(k, 4)} /h, half-life = {fmt(tHalf, 2)} h, CL = {fmt(CL, 2)} L/h</Text>
        <Text style={[st.read, st.readIn]}>C({fmt(t, 1)} h) = {fmt(cAtT, 2)} mg/L</Text>
        {single ? (
          <Text style={st.read}>One dose: after its peak the level halves every {fmt(tHalf, 1)} h</Text>
        ) : loading && dosingNow ? (
          <Text style={st.read}>With the loading dose the level is at steady state from the first dose</Text>
        ) : dosingNow ? (
          <Text style={st.read}>Share of steady state reached: 1 − e^(−kt) = {fmt(100 * fractionOfSteadyState(k, t), 1)}%</Text>
        ) : (
          <Text style={st.read}>{mode === "infusion" ? "Infusion stopped" : "Last dose given"} at {fmt(lastDose, 0)} h: the level now halves every {fmt(tHalf, 1)} h</Text>
        )}
        {single ? (
          <>
            {mode === "oral" ? <Text style={st.read}>t_max = ln(kₐ/k)/(kₐ − k) = {fmt(tPeak, 2)} h</Text> : null}
            <Text style={[st.read, st.readOut]}>AUC drawn (0–{fmt(tEnd, 0)} h) = {fmt(shadedAuc, 1)} mg·h/L</Text>
            <Text style={st.read}>AUC 0 to ∞ = {mode === "oral" ? "F·D" : "D"}/CL = {fmt(oneDoseAuc, 1)} mg·h/L</Text>
          </>
        ) : repeated ? (
          <>
            <Text style={st.read}>Accumulation factor R = 1/(1 − e^(−kτ)) = {fmt(R, 2)}</Text>
            <Text style={st.read}>
              {mode === "oral" ? "Steady-state peak" : "Css,max = (D/V)/(1 − e^(−kτ))"} = {fmt(ss.max, 2)}; trough = {fmt(ss.min, 2)} mg/L
            </Text>
            <Text style={st.read}>Average at steady state {mode === "oral" ? "F·D" : "D"}/(CL·τ) = {fmt(ss.avg, 2)} mg/L</Text>
            {loading ? (
              <Text style={[st.read, st.readOut]}>Loading dose = D × R = {fmt(loadingDose(p), 0)} mg{mode === "bolus" ? " (= Css,max × V)" : ""}</Text>
            ) : null}
            {mode === "oral" ? <Text style={st.read}>t_max = ln(kₐ/k)/(kₐ − k) = {fmt(tPeak, 2)} h</Text> : null}
            <Text style={[st.read, st.readOut]}>AUC over the shaded interval ({fmt(shaded.t0, 0)}–{fmt(shaded.t1, 0)} h) = {fmt(shadedAuc, 1)} mg·h/L</Text>
            <Text style={st.read}>AUC over one interval at steady state = {fmt(ssAuc, 1)} mg·h/L</Text>
            <Text style={st.read}>AUC of a single dose, 0 to ∞ ({mode === "oral" ? "F·D" : "D"}/CL) = {fmt(oneDoseAuc, 1)} mg·h/L</Text>
          </>
        ) : (
          <>
            <Text style={st.read}>Css = R₀/CL = {fmt(ss.avg, 2)} mg/L</Text>
            {loading ? <Text style={[st.read, st.readOut]}>Loading bolus = Css × V = {fmt(loadingDose(p), 0)} mg</Text> : null}
            <Text style={[st.read, st.readOut]}>AUC drawn (0–{fmt(tEnd, 0)} h) = {fmt(shadedAuc, 1)} mg·h/L</Text>
            <Text style={st.read}>AUC to ∞ of the infused dose = R₀·T/CL = {fmt(oneDoseAuc, 1)} mg·h/L</Text>
          </>
        )}
        {logScale ? <Text style={st.read}>On the log scale the falling part is a straight line: slope of ln C = −k = −{fmt(k, 4)} /h</Text> : null}
        {twoLevels && twoLv && !("error" in twoLv) ? (
          <Text style={[st.read, st.readOut, st.flag]}>
            From the two levels: k = ln(C₁/C₂)/(t₂ − t₁) = {fmt(twoLv.k, 3)} /h, t½ = {fmt(twoLv.halfLife, 2)} h, back-extrapolated C₀ = {fmt(twoLv.c0, 2)} mg/L
          </Text>
        ) : null}
      </View>

      <Text style={st.note}>
        dC/dt = input/V − kC. Each dose decays on its own exponential and the doses add; the level climbs until
        what is eliminated each interval equals what is given, which takes about 4–5 half-lives whatever the
        dose. Drag across the plot to read the level at any time.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

function LegendKey({ color, label, shape = "line" }: { color: string; label: string; shape?: "line" | "block" | "point" }) {
  const st = useStyles();
  const dims = shape === "point" ? { width: 10, height: 10, borderRadius: 1 } : shape === "block" ? { width: 18, height: 10 } : { width: 18, height: 3 };
  return (
    <View style={st.legendItem}>
      <View style={[st.legendSwatch, dims, { backgroundColor: color }]} />
      <Text style={st.legendLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  widget: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card, padding: 14, gap: 10 },
  title: { ...widgetType.title, color: colors.text },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetsTight: { flexDirection: "row", gap: 6 },
  preset: { paddingHorizontal: 10, paddingVertical: 6, minHeight: 32, borderRadius: 999, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  presetOn: { borderColor: colors.primary },
  presetText: { ...widgetType.choice, color: colors.text },
  presetTextOn: { color: colors.primary, fontWeight: "600" },
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  control: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  controlHead: { flexDirection: "row", justifyContent: "space-between" },
  controlLabel: { ...widgetType.label, color: colors.muted },
  input: { ...widgetType.input, padding: 8, minHeight: 36, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text },
  error: { ...widgetType.flag, color: colors.accent, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  levels: { gap: 6 },
  levelGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  plotLabel: { ...widgetType.legend, color: colors.muted },
  plotWrap: { width: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { borderRadius: 2 },
  legendLabel: { ...widgetType.legend, color: colors.muted },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readIn: { color: colors.primary, fontWeight: "600" },
  readOut: { color: colors.accent, fontWeight: "600" },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
