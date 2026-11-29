// "All my decks" or one deck (with its sub-decks), chosen from the learner's
// decks in the website's tree order: the deck filter on Statistics, Custom
// study and Your cards.
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { deckForest, visibleNodes } from "@/lib/decks";
import { makeStyles, useColors } from "@/lib/theme";
import type { Deck } from "@/lib/types";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { tap } from "./ui";

export function DeckPicker({ value, onChange }: { value: string; onChange: (deckId: string) => void }) {
  const colors = useColors();
  const st = useStyles();
  const decks = useQuery({ queryKey: ["decks-mine"], queryFn: () => api.get<{ decks: Deck[] }>("/flashcards/shared") });
  const rows = useMemo(() => {
    const list = decks.data?.decks || [];
    return visibleNodes(deckForest(list), new Set(list.map((d) => d.id)));
  }, [decks.data]);
  const [open, setOpen] = useState(false);
  const name = rows.find((n) => String(n.deck.id) === value)?.deck.title || "All my decks";
  const choose = (id: string) => { tap(); setOpen(false); if (id !== value) onChange(id); };
  return (
    <>
      <Pressable onPress={() => { tap(); setOpen(true); }} style={st.field} accessibilityRole="button" accessibilityLabel={`Deck: ${name}`}>
        <Text style={st.label}>Deck</Text>
        <Text style={st.value} numberOfLines={1}>{name}</Text>
        <Icon name="down" size={18} color={colors.muted} />
      </Pressable>
      <Sheet open={open} title="Deck" tall onClose={() => setOpen(false)}>
        <ScrollView>
          {[{ id: "", title: "All my decks", depth: 0 }, ...rows.map((n) => ({ id: String(n.deck.id), title: n.deck.title, depth: n.depth }))].map((row) => (
            <Pressable key={row.id || "all"} onPress={() => choose(row.id)} style={[st.row, { paddingLeft: 18 + row.depth * 18 }]}
              accessibilityRole="radio" accessibilityState={{ checked: row.id === value }} accessibilityLabel={row.title}>
              <Text style={[st.rowText, row.id === value && { color: colors.primary, fontWeight: "700" }]}>{row.title}</Text>
              {row.id === value ? <Icon name="check" size={18} color={colors.primary} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  label: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  value: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600", textAlign: "right" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingRight: 18, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowText: { flex: 1, color: colors.text, fontSize: 15.5 },
}));
