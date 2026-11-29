// Two alveoli, one airway — ported from the website's LaplaceAlveoliWidget
// (LaplaceAlveoliWidget.jsx, since deleted) onto react-native-svg and
// RangeSlider. Written for the Neonatal RDS article.
//
// Without surfactant the lining has the same tension everywhere, so the
// smaller alveolus has the higher pressure and empties into the larger.
// With surfactant the film is most crowded, and the tension lowest, in the
// smaller alveolus, which offsets its smaller radius. tension, alveolus,
// flowBetween, fmt1 and fmtT are this widget's own maths (./laplaceAlveoliMath),
// ported by hand because, like on the website, there is no shared model
// file behind it — tests/widgets-laplace-alveoli.test.cjs lifts the real
// functions out of the website's .jsx source to prove the two agree.
//
// Placed as `![caption](/widgets/laplace-alveoli)` (see ./index).
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";

import { alpha, makeStyles, useColors, widgetType } from "@/lib/theme";
import { alveolus, flowBetween, fmt1, fmtT } from "./laplaceAlveoliMath";
import { RangeSlider } from "./RangeSlider";
import { plotWidthFor, useWidgetWidth } from "./useWidgetWidth";
import { webOnly, webPreset, webPresetGroup } from "./webOnly";

type Point = { x: number; y: number };

/** A small filled triangle at `to`, pointing the way the line from `from`
 * to `to` runs — the native stand-in for the website's SVG <marker>
 * arrowhead, which react-native-svg's own Marker element isn't wired up
 * for elsewhere in this app. */
function arrowHead(from: Point, to: Point, size = 7) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const base = { x: to.x - ux * size, y: to.y - uy * size };
  const left = { x: base.x + px * (size * 0.6), y: base.y + py * (size * 0.6) };
  const right = { x: base.x - px * (size * 0.6), y: base.y - py * (size * 0.6) };
  return `${to.x},${to.y} ${left.x},${left.y} ${right.x},${right.y}`;
}

export function LaplaceAlveoliWidget({ caption }: { caption?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [rA, setRA] = useState(50);
  const [rB, setRB] = useState(100);
  const [surfactant, setSurfactant] = useState(false);
  const [width, onLayout] = useWidgetWidth();

  const A = useMemo(() => alveolus(rA, surfactant), [rA, surfactant]);
  const B = useMemo(() => alveolus(rB, surfactant), [rB, surfactant]);
  const flow = flowBetween(A, B);

  const narrow = width < 480;
  const W = plotWidthFor(width);
  const H = narrow ? 250 : 270;
  const maxR = narrow ? Math.min(58, W / 6) : 70;
  const scale = (r: number) => (r / 150) * maxR;
  const cy = 90;
  const ax = W * 0.25;
  const bx = W * 0.75;
  const jx = W / 2;
  const jy = cy + maxR + 30;
  const stemY = H - 64;
  const edge = (cx: number, r: number): Point => ({ x: cx, y: cy + scale(r) });
  const eA = edge(ax, rA);
  const eB = edge(bx, rB);

  // Equal radii give equal pressures, so whenever gas flows the two differ in size.
  const describe = (src: string, dst: string, rs: number, rd: number) =>
    rs < rd
      ? `Gas flows from ${src} into ${dst}: the smaller alveolus empties into the larger`
      : `Gas flows from ${src} into ${dst}: the larger alveolus empties into the smaller, so their sizes even out`;
  const summary =
    flow === null
      ? "Pressures nearly equal: both stay open"
      : flow === "AtoB"
        ? describe("A", "B", rA, rB)
        : describe("B", "A", rB, rA);

  // The arrow runs along the airway from the emptying alveolus toward the junction and on to the other.
  const from = flow === "AtoB" ? eA : eB;
  const to = flow === "AtoB" ? eB : eA;
  const junction = { x: jx, y: jy - 8 };
  const p0: Point = { x: from.x + (jx - from.x) * 0.15, y: from.y + (jy - from.y) * 0.15 + 6 };
  const p2: Point = { x: to.x + (jx - to.x) * 0.15, y: to.y + (jy - to.y) * 0.15 + 6 };

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Two alveoli, one airway"}>
      <Text style={st.title}>Two alveoli, one airway</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Surfactant" {...webPresetGroup}>
        <Pressable onPress={() => setSurfactant(true)} style={[st.preset, surfactant && st.presetOn]}
          accessibilityRole="radio" accessibilityState={{ selected: surfactant }} {...webPreset(surfactant)}>
          <Text style={[st.presetText, surfactant && st.presetTextOn]}>With surfactant</Text>
        </Pressable>
        <Pressable onPress={() => setSurfactant(false)} style={[st.preset, !surfactant && st.presetOn]}
          accessibilityRole="radio" accessibilityState={{ selected: !surfactant }} {...webPreset(!surfactant)}>
          <Text style={[st.presetText, !surfactant && st.presetTextOn]}>Without surfactant</Text>
        </Pressable>
      </View>

      <View style={st.controls}>
        <RangeSlider label="Radius of alveolus A" value={rA} min={25} max={150} step={5} valueLabel={`${rA} µm`} onChange={setRA} />
        <RangeSlider label="Radius of alveolus B" value={rB} min={25} max={150} step={5} valueLabel={`${rB} µm`} onChange={setRB} />
      </View>

      <View style={st.plotWrap} onLayout={onLayout}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })}
          accessibilityLabel="Two alveoli joined by a shared airway">
          <Polyline points={`${eA.x},${eA.y} ${jx},${jy} ${eB.x},${eB.y}`} fill="none" stroke={colors.muted} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
          <Line x1={jx} y1={jy} x2={jx} y2={stemY} stroke={colors.muted} strokeWidth={7} strokeLinecap="round" opacity={0.45} />
          <Circle cx={ax} cy={cy} r={scale(rA)} fill={alpha(colors.primary, 0.12)} stroke={colors.primary} strokeWidth={2} />
          <Circle cx={bx} cy={cy} r={scale(rB)} fill={alpha(colors.primary, 0.12)} stroke={colors.primary} strokeWidth={2} />
          <SvgText x={ax} y={cy + 5} textAnchor="middle" fontSize={13} fontWeight="650" fill={colors.text}>A</SvgText>
          <SvgText x={bx} y={cy + 5} textAnchor="middle" fontSize={13} fontWeight="650" fill={colors.text}>B</SvgText>
          {flow && (
            <>
              <Polyline points={`${p0.x},${p0.y} ${junction.x},${junction.y} ${p2.x},${p2.y}`} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
              <Polygon points={arrowHead(junction, p2)} fill={colors.accent} />
            </>
          )}
          {/* Keyed by name, not radius: two alveoli of one size are two labels. */}
          {[["A", A, ax] as const, ["B", B, bx] as const].map(([name, alv, cx]) => (
            <SvgText key={`t${name}`} x={cx} y={H - 36} textAnchor="middle" fontSize={12} fill={colors.muted}>
              T {fmtT(alv.T)} dyn/cm
            </SvgText>
          ))}
          {[["A", A, ax] as const, ["B", B, bx] as const].map(([name, alv, cx]) => (
            <SvgText key={`p${name}`} x={cx} y={H - 18} textAnchor="middle" fontSize={12} fontWeight="600" fill={colors.text}>
              P {fmt1(alv.P)} cm H₂O
            </SvgText>
          ))}
        </Svg>
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        <Text style={st.read}>A: r {rA} µm, T {fmtT(A.T)} dyn/cm, P {fmt1(A.P)} cm H₂O</Text>
        <Text style={st.read}>B: r {rB} µm, T {fmtT(B.T)} dyn/cm, P {fmt1(B.P)} cm H₂O</Text>
        <Text style={[st.read, flow && st.flag]}>{summary}</Text>
      </View>

      <Text style={st.note}>
        Laplace: P = 2T ÷ r. Without surfactant the tension is the same in both, so the smaller alveolus has
        the higher pressure and empties into the larger. Surfactant lowers tension most where the film is most
        crowded, in the smaller alveolus, which cancels its smaller radius.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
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
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  flag: { backgroundColor: alpha(colors.accent, 0.13) },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
