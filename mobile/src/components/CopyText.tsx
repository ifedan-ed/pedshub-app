// Copy for a whole AI answer or explanation: the words only (lib/reading
// plainText), as the Soloclef app's answers have it. A reading text is
// selectable a paragraph at a time (components/ReadingText), and no
// selection crosses from one paragraph into the next, so a long text gets
// this quiet button too: an icon in the muted ink, a tick for a moment once
// copied, and the screen reader told so.
//
// The words are made at the press, not at every drawing: an answer being
// read is drawn often and its Copy pressed rarely.
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { makeStyles, useColors } from "@/lib/theme";
import { Icon } from "./Icon";
import { tap, useToast } from "./ui";

/** The tick shows this long after a copy. */
const COPIED_MS = 1500;

export function CopyText({ words, label, style, testID }: {
  /** The words to copy, made at the press. */
  words: () => string;
  /** What it copies, for the screen reader: "Copy answer", "Copy explanation". */
  label: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = () => {
    tap();
    Clipboard.setStringAsync(words()).then(
      () => {
        setCopied(true);
        AccessibilityInfo.announceForAccessibility("Copied");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => toast("Couldn't copy", { error: true }),
    );
  };
  return (
    <Pressable onPress={copy} hitSlop={8} accessibilityRole="button" accessibilityLabel={copied ? "Copied" : label} testID={testID}
      style={({ pressed }) => [st.btn, pressed && st.pressed, style]}>
      <Icon name={copied ? "check" : "copy"} size={18} color={copied ? colors.ok : colors.muted} />
    </Pressable>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  // 36 pt drawn, 52 to the finger with its hitSlop: as quiet as the text around it.
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
}));
