// How long a text may be, said near the end of it — instead of a field's
// `maxLength`, which stops typing and cuts a paste without a word (the end of
// what was pasted just goes missing). From nine tenths of `max` it shows the
// count; over it, by how much, and the caller keeps its send button off
// (`tooLong`). The server holds the same limit and refuses in words too.
import { StyleSheet, Text } from "react-native";

import { makeStyles } from "@/lib/theme";

export const tooLong = (text: string, max: number) => text.length > max;

export function LengthHint({ text, max }: { text: string; max: number }) {
  const st = useStyles();
  const n = text.length;
  if (n < max * 0.9) return null;
  const over = n > max;
  return (
    <Text style={[st.hint, over && st.over]} accessibilityLiveRegion="polite">
      {over
        ? `Too long by ${(n - max).toLocaleString("en-US")} character${n - max === 1 ? "" : "s"}: at most ${max.toLocaleString("en-US")}.`
        : `${n.toLocaleString("en-US")} of ${max.toLocaleString("en-US")} characters`}
    </Text>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  hint: { color: colors.muted, fontSize: 13 },
  over: { color: colors.danger, fontWeight: "700" },
}));
