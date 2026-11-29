// A heart from the website's drawer, drawn element by element with
// react-native-svg (native in every build since the first), so a tap on a
// chamber, a vessel or a feature selects it, as a click does on the website.
import { memo, useMemo } from "react";
import { Platform, View } from "react-native";
import Svg, { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from "react-native-svg";
import { FONT_FAMILY, type Drawing, type Layers, type Theme } from "@lab/heart";

import { svgNodes, type Node, type Tag } from "@/lib/lab/drawing";

// The drawer's own font stack in a browser (the web build), which otherwise
// draws SVG text in its serif default; on a phone the system face is what an
// unnamed font already is, and a CSS stack is not a font name there.
const FONT = Platform.OS === "web" ? FONT_FAMILY : undefined;

const SHAPES: Record<Exclude<Tag, "text">, React.ComponentType<Record<string, unknown>>> = {
  rect: Rect as never, path: Path as never, polygon: Polygon as never, line: Line as never, circle: Circle as never,
};

function HeartDrawingImpl({ drawing, theme, layers, keep, onPick }: {
  drawing: Drawing; theme: Theme; layers: Layers;
  /** The parts kept in full colour; the rest fade. Empty: nothing fades. */
  keep: readonly string[];
  /** A tap on a part; without it the drawing is a picture only (an operation step, a model, a case). */
  onPick?: (part: string) => void;
}) {
  // Rebuilt when the heart, a switch or the selection changes, never per frame.
  const nodes = useMemo(() => svgNodes(drawing, theme, layers, keep), [drawing, theme, layers, keep]);
  const press = (n: Node) => (onPick && n.part ? () => onPick(n.part!) : undefined);
  return (
    <View style={{ width: "100%", aspectRatio: drawing.width / drawing.height, backgroundColor: theme.bg }}
      accessible accessibilityRole="image" accessibilityLabel={drawing.alt}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
        <G fontFamily={FONT}>
        {nodes.map((n) => {
          if (n.tag === "text") return <SvgText key={n.key} {...n.props} onPress={press(n)}>{n.text}</SvgText>;
          const Shape = SHAPES[n.tag];
          return <Shape key={n.key} {...n.props} onPress={press(n)} />;
        })}
        </G>
      </Svg>
    </View>
  );
}

export const HeartDrawing = memo(HeartDrawingImpl);
