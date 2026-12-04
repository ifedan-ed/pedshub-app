// A citation mark in an AI Mode answer: the source's number, small, in a
// tinted rounded chip within the line, as the website draws its .ai-cite
// (frontend/src/pages/AiModePage.css), and tappable. It is an inline view
// in the paragraph's text, so a long sentence still wraps around it as
// text does.
//
// Inside a selectable paragraph on the iPhone (components/ReadingText) a
// view in the line can't be tapped (the text view lies over it), so there
// the mark is a run of the line's own text instead, tappable as a link is.
// A run answers only on its own characters (across the line's height), so
// it is made as wide as the chip with its margins: the number between
// figure spaces (each a digit wide, as the chip's padding) on the tint, and
// a narrow space either side of that, untinted but tappable (the chip's
// margin and hit slop). All of them are no-break spaces: a line never
// breaks inside the mark. With a screen reader on there is no text view,
// and the mark is the chip, read as "Source n".
import { Platform, Pressable, StyleSheet, Text } from "react-native";

import { alpha, makeStyles } from "@/lib/theme";
import { ReadingText, useInReadingBlock } from "./ReadingText";

/** The link address an answer's markers become (ai.tsx), read back by Markdown's `cite`. */
export const CITE_SCHEME = "pedshub-cite:";

export function CiteChip({ n, size, onPress }: { n: number; size: number; onPress: (n: number) => void }) {
  const st = useStyles();
  const inBlock = useInReadingBlock();
  const font = Math.round(size * 0.78 * 2) / 2;
  if (inBlock) {
    return (
      <ReadingText onPress={() => onPress(n)} testID={`ai-cite-${n}`} style={[st.runPad, { fontSize: size }]}>
        {"\u202f"}
        <ReadingText style={[st.run, { fontSize: font }]}>{`\u2007${n}\u2007`}</ReadingText>
        {"\u202f"}
      </ReadingText>
    );
  }
  // A phone stands an inline view on the line's baseline (its bottom there),
  // which lifts the number above the words; moved down to sit with them, as
  // the website's vertical-align: 1px does. The browser lines up the text
  // inside it by itself.
  const drop = Platform.OS === "web" ? 0 : Math.round(size * 0.2);
  return (
    <Pressable onPress={() => onPress(n)} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      accessibilityRole="link" accessibilityLabel={`Source ${n}`} testID={`ai-cite-${n}`}
      style={({ pressed }) => [st.chip, drop ? { transform: [{ translateY: drop }] } : null, pressed && st.pressed]}>
      <Text style={[st.text, { fontSize: font, lineHeight: Math.round(font * 1.45) }]}>{n}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  // The website's color-mix(primary 10%), and 22% while pressed (its :hover).
  chip: { marginHorizontal: 1, paddingHorizontal: 5, borderRadius: 5, backgroundColor: alpha(colors.primary, 0.1) },
  pressed: { backgroundColor: alpha(colors.primary, 0.22) },
  text: { color: colors.primary, fontWeight: "700" },
  // The chip as a run of text: the same tint and ink, without a box's corners.
  run: { color: colors.primary, fontWeight: "700", backgroundColor: alpha(colors.primary, 0.14) },
  // The untinted, tappable space either side of it.
  runPad: { backgroundColor: "transparent" },
}));
