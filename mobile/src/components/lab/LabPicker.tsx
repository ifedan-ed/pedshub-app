// A choice from a list (a heart, an age band, a rhythm), as the website's
// <select>: the current one on a full-width button, the list in a sheet.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { tap } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";

export interface PickRow { key: string; label: string; depth?: number; group?: string }

export function LabPicker({ title, current, rows, onPick, testID }: {
  /** What is picked ("Heart", "Age"): the sheet's title and the button's label. */
  title: string;
  current: string | null;
  rows: readonly PickRow[];
  onPick: (key: string) => void;
  testID?: string;
}) {
  const colors = useColors();
  const st = useStyles();
  const [open, setOpen] = useState(false);
  const here = rows.find((r) => r.key === current);
  return (
    <>
      <Pressable onPress={() => { tap(); setOpen(true); }} style={st.picker} accessibilityRole="button"
        accessibilityLabel={`${title}: ${here?.label ?? ""}. Change`} testID={testID}>
        <Text style={st.pickerText} numberOfLines={2}>{here ? here.label : title}</Text>
        <Icon name="down" size={18} color={colors.muted} />
      </Pressable>
      <Sheet open={open} title={title} onClose={() => setOpen(false)} tall>
        <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
          {rows.map((r, i) => (
            <GroupStart key={r.key} first={i === 0 || rows[i - 1].group !== r.group} group={r.group}>
              <Pressable onPress={() => { setOpen(false); if (r.key !== current) onPick(r.key); }}
                style={({ pressed }) => [st.option, { paddingLeft: 18 + (r.depth ?? 0) * 16 }, pressed && { backgroundColor: colors.bg }]}
                accessibilityRole="button" accessibilityState={{ selected: r.key === current }}>
                <Text style={[st.optionText, r.key === current && st.here]}>{r.depth ? "↳ " : ""}{r.label}</Text>
              </Pressable>
            </GroupStart>
          ))}
        </ScrollView>
      </Sheet>
    </>
  );
}

/** A row, under its group's heading where a new group begins. */
function GroupStart({ first, group, children }: { first: boolean; group?: string; children: React.ReactNode }) {
  const st = useStyles();
  return <>{first && group ? <Text style={st.group}>{group}</Text> : null}{children}</>;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  picker: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 10 },
  pickerText: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
  group: { color: colors.subtle, fontSize: 12.5, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  option: { minHeight: 46, justifyContent: "center", paddingRight: 18, paddingVertical: 8 },
  optionText: { color: colors.text, fontSize: 15.5, fontWeight: "600" },
  here: { color: colors.text, fontWeight: "800" },
}));
