// Your cards, as the website's page (frontend/src/pages/MyCardsPage.jsx): the
// learner's own card browser. Find cards by words or search terms, see where
// each stands, and suspend, unsuspend, bury or reset a selection, for this
// learner only, each change one Undo away.
import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { DeckPicker } from "@/components/DeckPicker";
import { Icon } from "@/components/Icon";
import { ScreenHead } from "@/components/ScreenHead";
import { Button, ErrorBox, Loading, tap, useToast } from "@/components/ui";
import * as DS from "@/lib/deckStudy";
import { plainWikiText } from "@/lib/highlights";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

const LIMIT = 50;

export default function MyCards() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const params = useLocalSearchParams<{ deck?: string }>();
  const [deckId, setDeckId] = useState(params.deck || "");
  const [search, setSearch] = useState("");
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [lastOp, setLastOp] = useState<DS.BulkOp | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = useInfiniteQuery({
    queryKey: ["browse", settled, deckId],
    queryFn: ({ pageParam }) => DS.browse(settled, deckId, pageParam, LIMIT),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const have = pages.reduce((n, p) => n + p.cards.length, 0);
      return have < last.total ? have : undefined;
    },
  });
  const cards = list.data?.pages.flatMap((p) => p.cards) || [];
  const total = list.data?.pages[0]?.total ?? 0;
  // A new search or deck starts with nothing chosen.
  const key = `${settled}|${deckId}`;
  const [chosenFor, setChosenFor] = useState(key);
  if (chosenFor !== key) { setChosenFor(key); setChosen(new Set()); }

  const toggle = (id: number) => { tap(); setChosen((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const selectAll = async () => {
    try { setChosen(new Set(await DS.browseIds(settled, deckId))); } catch (e: any) { toast(e.message || "Could not select them", { error: true }); }
  };
  const act = async (action: "suspend" | "unsuspend" | "bury" | "reset") => {
    setConfirmReset(false);
    setBusy(true);
    try {
      setLastOp(await DS.bulk(action, [...chosen]));
      setChosen(new Set());
      qc.invalidateQueries({ queryKey: ["browse"] });
      qc.invalidateQueries({ queryKey: ["queue-summary"] });
      qc.invalidateQueries({ queryKey: ["decks-mine"] });
    } catch (e: any) { toast(e.message || "Could not do that", { error: true }); }
    setBusy(false);
  };
  const undo = async () => {
    if (!lastOp?.id) return;
    try {
      await DS.undoBulk(lastOp.id);
      setLastOp(null);
      qc.invalidateQueries({ queryKey: ["browse"] });
      qc.invalidateQueries({ queryKey: ["queue-summary"] });
    } catch (e: any) { toast(e.message || "Could not undo that", { error: true }); }
  };
  const n = chosen.size;

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Your cards" />
      <View style={{ paddingHorizontal: gutter, gap: 8, paddingBottom: 8 }}>
        <View style={st.search}>
          <Icon name="search" size={18} color={colors.subtle} />
          <TextInput style={st.searchInput} value={search} onChangeText={setSearch} placeholder="Search your cards, e.g. croup" placeholderTextColor={colors.subtle}
            autoCapitalize="none" autoCorrect={false} spellCheck={false} accessibilityLabel="Search your cards" />
        </View>
        <DeckPicker value={deckId} onChange={setDeckId} />
        <View style={st.bar}>
          <Text style={st.count}>{total} card{total === 1 ? "" : "s"}{n ? ` · ${n} chosen` : ""}</Text>
          {n ? <Button small label="Clear" onPress={() => setChosen(new Set())} /> : <Button small label="Select all" disabled={!total} onPress={selectAll} />}
        </View>
        {n ? (
          confirmReset ? (
            <View style={st.confirm}>
              <Text style={st.confirmText}>Reset {n} card{n === 1 ? "" : "s"} to new? Your review history is kept.</Text>
              <View style={st.actions}>
                <Button small kind="danger" label="Reset" busy={busy} onPress={() => act("reset")} style={{ flex: 1 }} />
                <Button small label="Cancel" onPress={() => setConfirmReset(false)} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <View style={st.actions}>
              <Button small label="Suspend" disabled={busy} onPress={() => act("suspend")} style={{ flex: 1 }} />
              <Button small label="Unsuspend" disabled={busy} onPress={() => act("unsuspend")} style={{ flex: 1 }} />
              <Button small label="Bury" disabled={busy} onPress={() => act("bury")} style={{ flex: 1 }} />
              <Button small kind="danger" label="Reset" disabled={busy} onPress={() => setConfirmReset(true)} style={{ flex: 1 }} />
            </View>
          )
        ) : null}
        {lastOp ? (
          <View style={st.undoBar} accessibilityRole="alert">
            <Text style={st.undoText}>{lastOp.summary}</Text>
            {lastOp.id ? <Pressable onPress={undo} style={st.undoBtn} accessibilityRole="button" accessibilityLabel="Undo"><Text style={st.undoBtnText}>Undo</Text></Pressable> : null}
            <Pressable onPress={() => setLastOp(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss"><Icon name="x" size={18} color={colors.onNavyMuted} /></Pressable>
          </View>
        ) : null}
      </View>
      {list.error && !list.data ? <ErrorBox message={(list.error as Error).message || "Could not search your cards"} onRetry={() => list.refetch()} /> : (
        <FlatList
          data={cards}
          keyExtractor={(c) => String(c.id)}
          contentContainerStyle={{ ...page, paddingHorizontal: gutter, paddingBottom: 30, gap: 6 }}
          onEndReached={() => { if (list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={list.isLoading ? <Loading /> : <Text style={st.none}>No cards match.</Text>}
          ListFooterComponent={list.isFetchingNextPage ? <Loading /> : null}
          renderItem={({ item: card }) => {
            const on = chosen.has(card.id);
            const front = plainWikiText(card.front);
            return (
              <Pressable onPress={() => toggle(card.id)} style={[st.card, on && st.cardOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                accessibilityLabel={`Choose card: ${front.slice(0, 60)}`}>
                <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={14} color={colors.onFill} strokeWidth={3} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={st.front} numberOfLines={3}>{front}</Text>
                  <Text style={st.meta}>
                    {card.deck_title} · {card.state} · {DS.dueText(card)}
                    {card.lapses ? ` · ${card.lapses} lapse${card.lapses === 1 ? "" : "s"}` : ""}
                    {card.suspended ? " · suspended" : ""}{card.buried ? " · buried" : ""}
                    {card.is_leech ? " · leech" : ""}{card.withdrawn ? " · withdrawn" : ""}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12 },
  searchInput: { flex: 1, height: 44, color: colors.text, fontSize: 15.5 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { flex: 1, color: colors.muted, fontWeight: "700", fontSize: 14.5 },
  actions: { flexDirection: "row", gap: 6 },
  confirm: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.warnBg },
  confirmText: { color: colors.warnFg, fontSize: 14.5 },
  undoBar: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 12, backgroundColor: colors.navy },
  undoText: { flex: 1, color: colors.onNavy, fontSize: 14 },
  undoBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.navyBtn },
  undoBtnText: { color: colors.onNavy, fontWeight: "800" },
  card: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  cardOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  box: { width: 22, height: 22, marginTop: 2, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  front: { color: colors.text, fontSize: 15, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 13, marginTop: 3 },
  none: { color: colors.muted, fontSize: 15, padding: 20, textAlign: "center" },
}));
