// Custom study, as the website's page (frontend/src/pages/CustomStudyPage.jsx):
// the site's shortcuts (failed today, review ahead…), each only a search and
// each with how many cards it finds; the search itself to edit; a deck; an
// order; then Start, which goes through the cards without recording anything.
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQueries, useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { DeckPicker } from "@/components/DeckPicker";
import { Icon } from "@/components/Icon";
import { ScreenHead } from "@/components/ScreenHead";
import { Button, Segmented, tap } from "@/components/ui";
import * as DS from "@/lib/deckStudy";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

const ORDERS: ["due" | "random" | "added", string][] = [["due", "Most overdue"], ["random", "Shuffled"], ["added", "As written"]];
const same = (a?: string, b?: string) => (a || "").trim() === (b || "").trim();

/** The search typed, settled once typing pauses. */
function useSettled(value: string, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export default function CustomStudy() {
  const colors = useColors();
  const st = useStyles();
  const params = useLocalSearchParams<{ deck?: string; search?: string }>();
  const [deckId, setDeckId] = useState(params.deck || "");
  const [search, setSearch] = useState(params.search || "");
  const [order, setOrder] = useState<"due" | "random" | "added">("due");
  const settled = useSettled(search);
  const copy = useQuery({ queryKey: ["study-copy"], queryFn: DS.studyCopy, staleTime: 3_600_000 });
  const shortcuts = copy.data?.custom || [];
  // How many cards the search finds: the same request Start makes, counting only.
  const counted = useQuery({ queryKey: ["custom-count", settled, deckId], queryFn: () => DS.customStudy(settled, deckId, 1), retry: false });
  const each = useQueries({
    queries: shortcuts.map((s) => ({ queryKey: ["custom-count", s.search, deckId], queryFn: () => DS.customStudy(s.search, deckId, 1), retry: false })),
  });
  const active = shortcuts.find((s) => same(search, s.search));
  const count = counted.data?.total ?? null;
  const start = () => router.push({ pathname: "/review", params: { custom: search, order, ...(deckId ? { deck: deckId } : {}) } });

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Custom study" />
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
        {shortcuts.length ? (
          <View style={st.grid}>
            {shortcuts.map((s, i) => {
              const n = each[i]?.data?.total;
              const on = !!active && same(active.search, s.search);
              return (
                <Pressable key={s.key} onPress={() => { tap(); setSearch(s.search); }} style={[st.shortcut, on && st.on, n === 0 && { opacity: 0.55 }]}
                  accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={n != null ? `${s.label}, ${n} card${n === 1 ? "" : "s"}` : s.label}>
                  <Text style={[st.shortcutLabel, on && { color: colors.primary }]} numberOfLines={2}>{s.label}</Text>
                  <Text style={[st.shortcutN, on && { color: colors.primary }]}>{n ?? " "}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <Text style={st.label}>Search{active ? <Text style={st.source}>{`  from ${active.label}`}</Text> : search.trim() ? <Text style={st.source}>  your own</Text> : null}</Text>
          <View style={st.search}>
            <TextInput style={st.searchInput} value={search} onChangeText={setSearch} placeholder="tag:cardiology is:due, rated:1:1 …" placeholderTextColor={colors.subtle}
              autoCapitalize="none" autoCorrect={false} spellCheck={false} accessibilityLabel="Search" />
            {search ? <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear"><Icon name="x" size={18} color={colors.muted} /></Pressable> : null}
          </View>
        </View>

        <DeckPicker value={deckId} onChange={setDeckId} />
        <View style={{ gap: 6 }}>
          <Text style={st.label}>Order</Text>
          <Segmented value={order} onChange={setOrder} options={ORDERS} />
        </View>
        {counted.error ? <Text style={st.error}>{(counted.error as Error).message || "That search cannot be read"}</Text> : null}
      </ScrollView>
      <View style={st.foot}>
        <View style={st.footIn}>
          <Text style={st.count}>{count === null ? "" : `${count} card${count === 1 ? "" : "s"}${count > 200 ? " · first 200" : ""}`}</Text>
          <Button kind="primary" icon="play" label="Start" disabled={!count} onPress={start} style={{ flex: 1 }} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  shortcut: { width: "48.5%", minHeight: 62, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 10, justifyContent: "space-between" },
  on: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  shortcutLabel: { color: colors.text, fontSize: 14.5, fontWeight: "700" },
  shortcutN: { color: colors.muted, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"], textAlign: "right" },
  label: { color: colors.text, fontSize: 15, fontWeight: "800" },
  source: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12 },
  searchInput: { flex: 1, height: 44, color: colors.text, fontSize: 15 },
  error: { color: colors.danger, fontSize: 14 },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  count: { color: colors.muted, fontWeight: "700", fontSize: 14.5, minWidth: 90 },
}));
