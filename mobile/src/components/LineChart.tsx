// The website's score over time (frontend/src/components/LineChart.jsx): the
// running score as a line over the sessions, each session a dot, the 75%
// rule dashed; touch a dot for that session's own figure.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";

import { makeStyles, useColors } from "@/lib/theme";

type Point = { attempt_id: number; date: string | null; answered: number; percent: number; running: number };

const PAD = { top: 16, right: 18, bottom: 30, left: 36 };
const W = 520;
const H = 190;
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const GRID = [0, 25, 50, 75, 100];

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

export function LineChart({ points, target = 75 }: { points: Point[]; target?: number }) {
  const colors = useColors();
  const st = useStyles();
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  if (points.length < 2) return null;
  const toX = (i: number) => PAD.left + (i / (points.length - 1)) * PLOT_W;
  const toY = (v: number) => PAD.top + PLOT_H - (Math.max(0, Math.min(100, v)) / 100) * PLOT_H;
  const line = points.map((p, i) => `${toX(i)},${toY(p.running)}`).join(" L ");
  const area = `M ${toX(0)},${toY(0)} L ${line} L ${toX(points.length - 1)},${toY(0)} Z`;
  const ticks = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);
  const p = picked != null ? points[picked] : null;
  // The touch lands on the session nearest it along the line.
  const pick = (x: number) => {
    const at = (x / (width || 1)) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(toX(i) - at) < Math.abs(toX(best) - at)) best = i;
    setPicked(best);
  };
  return (
    <View>
      <Pressable onPress={(e) => pick(e.nativeEvent.locationX)} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityRole="image" accessibilityLabel={`Score over time: ${points[0].running}% at the start, ${points[points.length - 1].running}% now, over ${points.length} sessions`}>
        <Svg width="100%" height={undefined} viewBox={`0 0 ${W} ${H}`} style={{ aspectRatio: W / H }}>
          {GRID.map((v) => (
            <G key={v}>
              <Line x1={PAD.left} y1={toY(v)} x2={PAD.left + PLOT_W} y2={toY(v)} stroke={v === target ? colors.correctFg : colors.border}
                strokeWidth={1} strokeDasharray={v === target ? "5 4" : undefined} />
              <SvgText x={PAD.left - 6} y={toY(v) + 4} textAnchor="end" fontSize={11} fill={colors.muted}>{`${v}%`}</SvgText>
            </G>
          ))}
          <Path d={area} fill={colors.primary} fillOpacity={0.08} />
          <Path d={`M ${line}`} fill="none" stroke={colors.primary} strokeWidth={2.2} />
          {points.map((pt, i) => (
            <G key={pt.attempt_id ?? i}>
              <Circle cx={toX(i)} cy={toY(pt.running)} r={i === picked ? 6 : 3.5} fill={pt.percent >= target ? colors.correctFg : colors.primary} />
              {ticks.has(i) ? <SvgText x={toX(i)} y={PAD.top + PLOT_H + 17} textAnchor="middle" fontSize={11} fill={colors.muted}>{day(pt.date)}</SvgText> : null}
            </G>
          ))}
        </Svg>
      </Pressable>
      {p ? <Text style={st.tip}>{day(p.date)}: this session {p.percent}% of {p.answered}; overall {p.running}%</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  tip: { color: colors.text, fontSize: 13.5, marginTop: 4, textAlign: "center" },
}));
