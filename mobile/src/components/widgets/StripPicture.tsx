// The four strips of "how the area is added up", drawn as they are listed —
// ported from the small StripPicture inside the website's
// AreaFunctionWidget.jsx, with react-native-svg instead of a DOM <svg>.
import { Fragment } from "react";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { fmt } from "@/shared/widgets/plotHelpers";
import { alpha, useColors } from "@/lib/theme";
import type { StripRow } from "./areaFunctionMath";
import { webOnly } from "./webOnly";

export function StripPicture({
  fn, a, x, rows, width,
}: {
  fn: (x: number) => number;
  a: number;
  x: number;
  rows: StripRow[];
  width: number;
}) {
  const colors = useColors();
  const W = Math.min(width || 320, 360);
  const H = 150;
  const pad = { l: 8, r: 8, t: 10, b: 22 };
  const lo = Math.min(a, x);
  const hi = Math.max(a, x);
  const span = hi - lo || 1;
  const xs = Array.from({ length: 61 }, (_, i) => lo + (span * i) / 60);
  const ys = xs.map((u) => fn(u)).filter(Number.isFinite);
  const heights = rows.map((r) => r.height).filter(Number.isFinite);
  const yMax = Math.max(0, ...ys, ...heights);
  const yMin = Math.min(0, ...ys, ...heights);
  const px = (u: number) => pad.l + ((u - lo) / span) * (W - pad.l - pad.r);
  const py = (v: number) => H - pad.b - ((v - yMin) / ((yMax - yMin) || 1)) * (H - pad.t - pad.b);
  const line = xs
    .map((u) => [u, fn(u)] as const)
    .filter(([, v]) => Number.isFinite(v))
    .map(([u, v]) => `${px(u).toFixed(1)},${py(v).toFixed(1)}`)
    .join(" ");
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} {...webOnly({ role: "img" as const })} accessibilityLabel={`The area from ${fmt(a, 2)} to ${fmt(x, 2)} as four rectangles`}>
      <Line x1={pad.l} x2={W - pad.r} y1={py(0)} y2={py(0)} stroke={colors.muted} strokeWidth={1} />
      {rows.map((r, i) => {
        const x1 = px(Math.min(r.from, r.to));
        const x2 = px(Math.max(r.from, r.to));
        const y1 = py(Math.max(0, r.height));
        const y2 = py(Math.min(0, r.height));
        return (
          <Fragment key={r.from}>
            <Rect x={x1} y={y1} width={Math.max(0, x2 - x1)} height={Math.max(0, y2 - y1)} fill={alpha(colors.accentFill, 0.35)} stroke={colors.accent} strokeWidth={1.2} />
            <Circle cx={px(r.mid)} cy={py(r.height)} r={3} fill={colors.accent} />
            <SvgText x={(x1 + x2) / 2} y={H - 6} textAnchor="middle" fontSize={12} fontWeight="600" fill={colors.accent}>{i + 1}</SvgText>
          </Fragment>
        );
      })}
      <Polyline points={line} fill="none" stroke={colors.primary} strokeWidth={2.5} />
    </Svg>
  );
}
