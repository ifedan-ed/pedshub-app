// The website's ring (frontend/src/components/Donut.jsx): correct, correct
// after a tip, incorrect and unanswered around one circle, the share correct
// in the middle.
import Svg, { Circle, Text as SvgText } from "react-native-svg";

import { useColors } from "@/lib/theme";

const R = 54;
const C = 2 * Math.PI * R;

export function Donut({ correct, hinted = 0, incorrect, skipped, size = 132 }: { correct: number; hinted?: number; incorrect: number; skipped: number; size?: number }) {
  const colors = useColors();
  const total = correct + hinted + incorrect + skipped;
  if (!total) return null;
  let offset = 0;
  const arcs = [
    { value: correct, colour: colors.correctFg },
    { value: hinted, colour: colors.correctBd },
    { value: incorrect, colour: colors.wrongFg },
    { value: skipped, colour: colors.border },
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 140 140" accessibilityRole="image"
      accessibilityLabel={`${correct} correct, ${hinted} correct with a tip, ${incorrect} incorrect, ${skipped} unanswered`}>
      {arcs.map((arc, i) => {
        const length = (arc.value / total) * C;
        const node = (
          <Circle key={i} cx={70} cy={70} r={R} fill="none" stroke={arc.colour} strokeWidth={16}
            strokeDasharray={`${length} ${C - length}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
        );
        offset += length;
        return node;
      })}
      <SvgText x={70} y={68} textAnchor="middle" fontSize={24} fontWeight="800" fill={colors.text}>
        {`${Math.round(((correct + hinted) / total) * 100)}%`}
      </SvgText>
      <SvgText x={70} y={88} textAnchor="middle" fontSize={13} fill={colors.muted}>correct</SvgText>
    </Svg>
  );
}
