// Previous and next for a list shown ten at a time (lib/paging), as the
// website's pagers: drawn only when there is a second page, since a count and
// two dead arrows under a list that fits on one screen is furniture.
//
// Two arrangements, one per website pager:
// - "split": ‹ Results 1–10 of 34 › centred, the session analysis page's
//   (AnalysisSessionPage.jsx, Study recommendations);
// - "end": 1 – 10 of 34 ‹ › to the right, the Analysis page's topics
//   (AnalysisPage.jsx, Knowledge profile).
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { tap } from "@/components/ui";
import { clampPage, pageCount, pageRange, PER_PAGE } from "@/lib/paging";
import { makeStyles } from "@/lib/theme";

type Props = {
  /** Zero-based; clamped here, so a list that shrank still reads right. */
  page: number;
  /** Rows in the whole list. */
  count: number;
  onPage: (page: number) => void;
  layout?: "split" | "end";
  perPage?: number;
  testID?: string;
};

export function Pager({ page, count, onPage, layout = "split", perPage = PER_PAGE, testID }: Props) {
  const st = useStyles();
  const pages = pageCount(count, perPage);
  if (pages <= 1) return null;
  const current = clampPage(page, count, perPage);
  const [from, to] = pageRange(current, count, perPage);
  const go = (next: number) => { tap(); onPage(next); };
  const arrow = (dir: "left" | "right") => {
    const disabled = dir === "left" ? current === 0 : current >= pages - 1;
    return (
      <Pressable disabled={disabled} onPress={() => go(current + (dir === "left" ? -1 : 1))} hitSlop={4}
        style={({ pressed }) => [st.button, disabled && st.off, pressed && st.pressed]}
        accessibilityRole="button" accessibilityState={{ disabled }}
        accessibilityLabel={dir === "left" ? "Previous page" : "Next page"}
        testID={testID ? `${testID}-${dir === "left" ? "previous" : "next"}` : undefined}>
        <Icon name={dir} size={20} />
      </Pressable>
    );
  };
  // The words a screen reader says for the count: "Results 1 to 10 of 34".
  const label = layout === "split" ? `Results ${from}–${to} of ${count}` : `${from} – ${to} of ${count}`;
  const words = <Text style={st.count} accessibilityLabel={`${layout === "split" ? "Results " : ""}${from} to ${to} of ${count}`}>{label}</Text>;
  return (
    <View style={[st.row, layout === "split" ? st.split : st.end]} testID={testID}>
      {layout === "split" ? <>{arrow("left")}{words}{arrow("right")}</> : <>{words}{arrow("left")}{arrow("right")}</>}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  split: { justifyContent: "center", gap: 14, paddingTop: 4 },
  end: { justifyContent: "flex-end" },
  // 40 points: a fingertip's target, where the website's arrows are 30 pixels.
  button: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  off: { opacity: 0.35 },
  pressed: { backgroundColor: colors.strong },
  count: { color: colors.muted, fontSize: 13.5, fontVariant: ["tabular-nums"] },
}));
