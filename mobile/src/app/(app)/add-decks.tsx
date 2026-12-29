// Decks available: the published decks as the tree they are (main decks
// closed until opened), as on the website's Add decks page. Adding a main
// deck brings the decks inside it, so those say whose they came with.
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { Button, Empty, ErrorBox, Loading, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { deckForest, rollUp, visibleNodes, type DeckNode } from "@/lib/decks";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { Deck } from "@/lib/types";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function AddDecks() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const decks = useQuery({ queryKey: ["decks-available"], queryFn: () => api.get<{ decks: Deck[] }>("/flashcards/available") });
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<number | null>(null);
  const roots = useMemo(() => deckForest(decks.data?.decks || []), [decks.data]);
  const rows = visibleNodes(roots, open);
  const hasTree = roots.some((n) => n.children.length);

  const toggle = (id: number) => {
    tap();
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const holderOf = (node: DeckNode<Deck>) => {
    for (let at = node.parent; at; at = at.parent) if (at.deck.added) return at.deck;
    return null;
  };
  const add = async (d: Deck) => {
    setPending(d.id);
    try {
      await api.put(`/flashcards/${d.id}/mine`);
      toast(`Added ${d.title}`);
      await decks.refetch();
      qc.invalidateQueries({ queryKey: ["decks-mine"] });
      qc.invalidateQueries({ queryKey: ["queue-summary"] });
    } catch (e: any) { toast(e.message, { error: true }); } finally { setPending(null); }
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.h1}>Decks available</Text>
      </View>
      {decks.isLoading && !decks.data ? <Loading /> : decks.error && !decks.data ? (
        <ErrorBox message={(decks.error as Error).message} onRetry={() => decks.refetch()} />
      ) : !rows.length ? <Empty icon="cards" title="No decks have been published yet." /> : (
        <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 8, paddingBottom: 40 }}>
          {rows.map((node) => {
            const d = node.deck;
            const kids = node.children.length;
            const isOpen = open.has(d.id);
            const within = !d.added && d.mine;
            return (
              <View key={d.id} style={[st.row, node.depth > 0 && st.sub, { marginLeft: node.depth * 18 }]}>
                {kids ? (
                  <Pressable onPress={() => toggle(d.id)} hitSlop={8} style={st.chev} accessibilityRole="button"
                    accessibilityLabel={`${isOpen ? "Close" : "Open"} ${d.title}`} accessibilityState={{ expanded: isOpen }}>
                    <Icon name={isOpen ? "down" : "right"} size={20} color={colors.muted} />
                  </Pressable>
                ) : hasTree ? <View style={st.chevSpace} /> : null}
                <Pressable style={{ flex: 1 }} onPress={kids ? () => toggle(d.id) : undefined} disabled={!kids}>
                  <Text style={st.title}>{d.title}</Text>
                  <Text style={st.meta} numberOfLines={3}>
                    {plural(kids ? rollUp(node, "card_count") : d.card_count || 0, "card")}
                    {kids ? ` · ${plural(kids, "sub-deck")}` : ""}
                    {d.description ? ` · ${d.description}` : ""}
                  </Text>
                </Pressable>
                {d.added ? <Text style={st.tag}>Added</Text>
                  : within ? <Text style={[st.tag, st.tagMuted]} numberOfLines={2}>With {holderOf(node)?.title || "its main deck"}</Text>
                  : <Button small kind="primary" icon="plus" label="Add" busy={pending === d.id} onPress={() => add(d)} />}
              </View>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h1: { color: colors.text, fontSize: 22, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingVertical: 12, paddingRight: 12, paddingLeft: 4 },
  sub: { backgroundColor: colors.faint },
  chev: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  chevSpace: { width: 12 },
  title: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 13.5, marginTop: 3, lineHeight: 18 },
  tag: { color: colors.correctFg, backgroundColor: colors.correctBg, fontSize: 12.5, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  tagMuted: { color: colors.muted, backgroundColor: colors.fill, maxWidth: 120, textAlign: "center" },
}));
