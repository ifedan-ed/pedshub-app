// A static figure an operation step names (what the heart drawer cannot
// draw), in the drawer's palette (lib/lab/figure.ts), sized to its own shape
// before it draws. Memoised: it changes only with the figure or the theme.
import { memo, useMemo } from "react";
import { Platform, Text, View } from "react-native";
import type { StaticFigure as Fig } from "@lab/cardiology/kit";
import type { Theme } from "@lab/heart";

import { figureAspect, figureXml } from "@/lib/lab/figure";
import { SvgPicture } from "../Picture";
import { useLabStyles } from "./LabParts";

function StaticFigureImpl({ fig, theme, caption }: { fig: Fig; theme: Theme; caption: string | null }) {
  const lab = useLabStyles();
  const xml = useMemo(() => figureXml(fig, theme, Platform.OS === "web"), [fig, theme]);
  return (
    <View style={{ gap: 6 }}>
      <View style={[lab.figure, { aspectRatio: figureAspect(fig), backgroundColor: theme.bg }]}
        accessible accessibilityRole="image" accessibilityLabel={fig.alt} testID="static-figure">
        {/* Through SvgPicture, as every drawing: its text escapes are undone (lib/svgText). */}
        <SvgPicture drawn={xml} />
      </View>
      {caption ? <Text style={lab.small}>{caption}{fig.caption ? ` ${fig.caption}` : ""}</Text> : null}
    </View>
  );
}

export const StaticFigure = memo(StaticFigureImpl);
