// A small ⓘ beside a figure's label that says what the figure means, in the
// app's own sheet. Two figures side by side that look as if they should agree
// ("61% answered correctly", "77% average session") are only trustworthy when
// each says how it is counted; the words are in lib/statInfo.ts. A tap, not a
// long press: nobody finds a long press.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { makeStyles, useColors } from "@/lib/theme";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

export function StatInfo({ label, text }: { label: string; text: string }) {
  const colors = useColors();
  const st = useStyles();
  const [open, setOpen] = useState(false);
  // The sheet's title is the label as a heading ("Answered correctly").
  const title = label.charAt(0).toUpperCase() + label.slice(1);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={12} style={({ pressed }) => [st.button, pressed && { opacity: 0.5 }]}
        accessibilityRole="button" accessibilityLabel={`About ${label}`} accessibilityHint={text} testID={`stat-info-${label}`}>
        <Icon name="info" size={14} color={colors.subtle} />
      </Pressable>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <View style={st.body}><Text style={st.text}>{text}</Text></View>
      </Sheet>
    </>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  button: { marginLeft: 4 },
  body: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10 },
  text: { color: colors.text, fontSize: 16, lineHeight: 23 },
}));
