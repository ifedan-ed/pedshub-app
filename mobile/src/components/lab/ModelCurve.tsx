// A model's curve (models.json "curve": the mixing model's saturation, body
// share and oxygen delivery against Qp:Qs), laid out by the website's own
// lab/cardiology/curve.ts and drawn with react-native-svg. Each panel is two
// layers: the lines, band, grid and ticks, which change only when an input
// other than the curve's own x changes, and the marker at the slider over
// them, the only thing that moves while that slider is dragged.
import { memo, useMemo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Svg, { G, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { markerX, panelLayout, type PanelLayout } from "@lab/cardiology/curve";
import { curvePanels, curvePoints, type Inputs, type Model } from "@lab/cardiology/models";
import { FONT_FAMILY, type Theme } from "@lab/heart";

import { makeStyles } from "@/lib/theme";

const FONT = Platform.OS === "web" ? FONT_FAMILY : undefined;

const PanelLines = memo(function PanelLines({ layout, colours, theme }: { layout: PanelLayout; colours: readonly string[]; theme: Theme }) {
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${layout.width} ${layout.height}`}>
      <G fontFamily={FONT}>
        {layout.bands.map((b) => <Rect key={b.label} x={b.x} y={b.y} width={b.width} height={b.height} fill={theme.accent} fillOpacity={0.16} />)}
        {layout.yTicks.map((t) => (
          <G key={t.value}>
            <Line x1={layout.left} x2={layout.right} y1={t.y} y2={t.y} stroke={theme.faint} strokeWidth={1} />
            <SvgText x={layout.left - 4} y={t.y + 3.5} textAnchor="end" fontSize={10} fill={theme.muted}>{String(t.value)}</SvgText>
          </G>
        ))}
        {layout.xTicks.map((t) => (
          <SvgText key={t.value} x={t.x} y={layout.height - 8} textAnchor="middle" fontSize={10} fill={theme.muted}>{String(t.value)}</SvgText>
        ))}
        {layout.lines.map((l, i) => <Polyline key={l.y} points={l.points} fill="none" stroke={colours[i % colours.length]} strokeWidth={2} />)}
      </G>
    </Svg>
  );
});

function Marker({ layout, x, colour }: { layout: PanelLayout; x: number; colour: string }) {
  const at = markerX(layout, x);
  if (at === null) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="curve-marker">
      <Svg width="100%" height="100%" viewBox={`0 0 ${layout.width} ${layout.height}`}>
        <Line x1={at} x2={at} y1={layout.top} y2={layout.bottom} stroke={colour} strokeWidth={1.2} strokeDasharray={[3, 3]} />
      </Svg>
    </View>
  );
}

function ModelCurveImpl({ model, inputs, theme }: { model: Model; inputs: Inputs; theme: Theme }) {
  const st = useStyles();
  const c = model.curve!;
  const colours = useMemo(() => [theme.series1, theme.series2, theme.series3], [theme]);
  // The curve does not depend on its own x: the points are keyed on every
  // other input, so dragging that slider keeps them (and the lines).
  const held = JSON.stringify({ ...inputs, [c.x]: c.from });
  const layouts = useMemo(() => {
    const points = curvePoints(model, JSON.parse(held) as Inputs);
    return curvePanels(model).map((p) => panelLayout(points, p.lines, p.bands, c.from, c.to));
  }, [model, held, c.from, c.to]);
  return (
    <View style={{ gap: 10 }} testID="model-curve">
      {layouts.map((layout, i) => (
        <View key={i} style={st.panel}>
          <View style={{ width: "100%", aspectRatio: layout.width / layout.height, backgroundColor: theme.bg }}
            accessible accessibilityRole="image" accessibilityLabel={`${layout.lines.map((l) => l.label).join(", ")} against ${c.x_label}`}>
            <PanelLines layout={layout} colours={colours} theme={theme} />
            <Marker layout={layout} x={inputs[c.x]} colour={theme.ink} />
          </View>
          <View style={st.keys}>
            {layout.lines.map((l, k) => (
              <View key={l.y} style={st.key}>
                <View style={[st.swatch, { backgroundColor: colours[k % colours.length] }]} />
                <Text style={st.keyText}>{l.label}{l.unit ? ` (${l.unit})` : ""}</Text>
              </View>
            ))}
            {layout.bands.map((b) => (
              <View key={b.label} style={st.key}>
                <View style={[st.swatch, st.bandKey, { backgroundColor: theme.accent }]} />
                <Text style={st.keyText}>{b.label}</Text>
              </View>
            ))}
            <Text style={st.xLabel}>x: {c.x_label}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export const ModelCurve = memo(ModelCurveImpl);

const useStyles = makeStyles((colors) => StyleSheet.create({
  panel: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: "hidden", backgroundColor: colors.card },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 10 },
  key: { maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 12, height: 4, borderRadius: 2 },
  bandKey: { height: 9, opacity: 0.3 },
  keyText: { flexShrink: 1, color: colors.text, fontSize: 13 },
  xLabel: { color: colors.muted, fontSize: 13 },
}));
