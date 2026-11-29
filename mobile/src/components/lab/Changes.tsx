// The printed numbers that moved (an operation's step, a path's stage) and
// an operation's saturations before and after, as the website's Changes.jsx:
// only numbers the lesion files print; a step that prints none shows nothing.
import { StyleSheet, Text, View } from "react-native";
import { pressureText } from "@lab/cardiology/explorer";
import type { BeforeAfter, Change } from "@lab/cardiology/operations";

import { makeStyles } from "@/lib/theme";
import { useLabStyles } from "./LabParts";

export function ChangeList({ changes }: { changes: readonly Change[] }) {
  const st = useStyles();
  if (!changes.length) return null;
  const text = (c: Change, v: string) => (c.field === "p" ? pressureText(v) : v);
  return (
    <View style={st.list} accessibilityLabel="Changed">
      {changes.map((c) => (
        <View key={`${c.label}-${c.field}`} style={st.row}>
          <Text style={st.key}>{c.label}</Text>
          <Text style={st.was}>{text(c, c.from)}</Text>
          <Text style={st.arrow} accessibilityLabel="to">→</Text>
          <Text style={st.now}>{text(c, c.to)}</Text>
        </View>
      ))}
    </View>
  );
}

export function BeforeAfterTable({ rows }: { rows: readonly BeforeAfter[] }) {
  const lab = useLabStyles();
  const st = useStyles();
  if (!rows.length) return null;
  return (
    <View style={lab.card} accessibilityLabel="Saturations">
      <View style={st.row}>
        <Text style={[st.key, st.head]}>Saturations</Text>
        <Text style={[st.cell, st.head]}>Before</Text>
        <Text style={[st.cell, st.head]}>After</Text>
      </View>
      {rows.map((r) => (
        <View key={r.label} style={[st.row, st.line]}>
          <Text style={st.key}>{r.label}</Text>
          <Text style={st.cell}>{r.before}</Text>
          <Text style={st.cell}>{r.after}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  list: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 30 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  key: { flex: 1, color: colors.muted, fontSize: 14.5, fontWeight: "600" },
  head: { color: colors.subtle, fontSize: 13, fontWeight: "700" },
  was: { color: colors.subtle, fontSize: 15, fontVariant: ["tabular-nums"] },
  arrow: { color: colors.subtle, fontSize: 15 },
  now: { color: colors.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  cell: { width: 70, textAlign: "right", color: colors.text, fontSize: 15, fontVariant: ["tabular-nums"] },
}));
