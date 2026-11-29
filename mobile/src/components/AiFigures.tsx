// Dr Ike's figures under an answer (src/lib/aiFigures.ts): each the PNG the
// server made of it, as wide as the answer and in the figure's own shape,
// light or dark by the phone's colour scheme, its title under it as the
// caption. Tapping one opens it full screen in the figure viewer, to zoom.
//
// Each comes by link and is loaded only when it comes near the screen
// (lib/onScreen.ts); until then its frame already has the figure's shape,
// so nothing moves when it lands. expo-image keeps it on disk afterwards
// (the link is the same for hours, and the server lets it be kept).
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";

import { figureSource, shownFigures, type ShownFigure } from "@/lib/aiFigures";
import { serverUrl } from "@/lib/api";
import { useOnScreen } from "@/lib/onScreen";
import { makeStyles, useScheme } from "@/lib/theme";
import { DrawnFigureViewer } from "./Figure";

export function AiFigures({ figures }: { figures: unknown }) {
  const st = useStyles();
  const list = shownFigures(figures, serverUrl());
  const scheme = useScheme();
  const [open, setOpen] = useState<ShownFigure | null>(null);
  if (!list.length) return null;
  return (
    <View style={st.list} testID="ai-figures">
      {list.map((f) => (
        <View key={f.key} style={st.figure}>
          <Pressable onPress={() => setOpen(f)} style={({ pressed }) => [st.frame, pressed && { opacity: 0.85 }]}
            accessibilityRole="imagebutton" accessibilityLabel={f.alt} accessibilityHint="Opens the figure full screen">
            <LazyFigure f={f} src={figureSource(f, scheme)} />
          </Pressable>
          {f.title ? <Text style={st.caption}>{f.title}</Text> : null}
        </View>
      ))}
      {open ? (
        <DrawnFigureViewer src={figureSource(open, scheme)} title={open.title} alt={open.alt} aspect={open.aspect} onClose={() => setOpen(null)} />
      ) : null}
    </View>
  );
}

/** One figure's picture, in its shape from the start, fetched once near the screen. */
function LazyFigure({ f, src }: { f: ShownFigure; src: string }) {
  const st = useStyles();
  const box = useRef<View>(null);
  const [seen, look] = useOnScreen(box);
  return (
    // collapsable={false}: Android would otherwise fold this view away and
    // it could not be measured.
    <View ref={box} collapsable={false} onLayout={look} style={[st.picture, { aspectRatio: f.aspect }]}>
      {seen ? (
        <Image source={{ uri: src }} style={st.fill} contentFit="contain" cachePolicy="disk" recyclingKey={f.key}
          transition={120} accessibilityLabel={f.alt} accessibilityIgnoresInvertColors />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  figure: { gap: 6 },
  frame: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  picture: { width: "100%" },
  fill: { width: "100%", height: "100%" },
  caption: { color: colors.muted, fontSize: 13.5, lineHeight: 19, fontWeight: "600" },
}));
