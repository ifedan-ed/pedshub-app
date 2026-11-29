// Gridlines, nice round tick labels, and — when zero actually falls inside the
// plotted range — a slightly bolder line marking the true x and y axes. Ported
// from the website's PlotAxes (PlotAxes.jsx, since deleted): the same
// axisTicks (src/shared/widgets/axisTicks.js, which the website runs too),
// drawn with react-native-svg instead of a DOM <svg>.
//
// `x`/`y` are the widget's own pixel-scale functions; `xDomain`/`yDomain`
// are the data ranges those functions were built from. `yTickList`, when
// given, replaces the round-number y ticks.
import { Fragment } from "react";
import { G, Line, Text as SvgText } from "react-native-svg";

import { axisTicks } from "@/shared/widgets/axisTicks";
import { useColors } from "@/lib/theme";

type Pad = { l: number; r: number; t: number; b: number };
type Tick = { value: number; label: string };

export function PlotAxes({
  xDomain, yDomain, x, y, W, H, pad, xCount = 5, yCount = 4, yTickList = null,
}: {
  xDomain: [number, number];
  yDomain: [number, number];
  x: (u: number) => number;
  y: (v: number) => number;
  W: number;
  H: number;
  pad: Pad;
  xCount?: number;
  yCount?: number;
  yTickList?: Tick[] | null;
}) {
  const colors = useColors();
  const [xMin, xMax] = xDomain;
  const [yLo, yHi] = yDomain;
  const xTicks = axisTicks(xMin, xMax, xCount);
  const yTicks = yTickList || axisTicks(yLo, yHi, yCount);
  const showZeroX = xMin < 0 && xMax > 0;
  const showZeroY = !yTickList && yLo < 0 && yHi > 0;

  return (
    <G>
      {yTicks.map(({ value, label }) => (
        <Fragment key={`y${value}`}>
          <Line x1={pad.l} x2={W - pad.r} y1={y(value)} y2={y(value)} stroke={colors.border} strokeWidth={1} />
          <SvgText x={pad.l - 5} y={y(value) + 4} textAnchor="end" fontSize={12} fill={colors.muted}>{label}</SvgText>
        </Fragment>
      ))}
      {xTicks.map(({ value, label }) => (
        <Fragment key={`x${value}`}>
          <Line x1={x(value)} x2={x(value)} y1={pad.t} y2={H - pad.b} stroke={colors.border} strokeWidth={1} />
          <SvgText x={x(value)} y={H - pad.b + 15} textAnchor="middle" fontSize={12} fill={colors.muted}>{label}</SvgText>
        </Fragment>
      ))}
      {showZeroY && <Line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke={colors.muted} strokeWidth={1.3} />}
      {showZeroX && <Line x1={x(0)} x2={x(0)} y1={pad.t} y2={H - pad.b} stroke={colors.muted} strokeWidth={1.3} />}
    </G>
  );
}
