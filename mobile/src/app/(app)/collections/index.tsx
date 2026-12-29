// Collections, as the website's (frontend/src/pages/CollectionsPage.jsx): the
// learner's own collections of saved articles and images, sorted by last
// used, date made, name or how much is in them, and a new one made here.
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { ScreenHead } from "@/components/ScreenHead";
import { Button, Card, Chip, Empty, ErrorBox, Loading, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { CollectionRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";
import { LengthHint, tooLong } from "@/components/LengthHint";

/** The longest name the server takes for a collection. */
const NAME_MAX = 200;

const SORTS: [Sort, string][] = [["used", "Last used"], ["created", "Date created"], ["title", "Name"], ["size", "Amount saved"]];
type Sort = "used" | "created" | "title" | "size";

/** "3 articles · 2 images", and nothing about whichever it has none of. */
const countOf = (c: CollectionRow) => {
  const parts = [];
  if (c.article_count) parts.push(`${c.article_count} article${c.article_count === 1 ? "" : "s"}`);
  if (c.image_count) parts.push(`${c.image_count} image${c.image_count === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : "Empty";
};
const when = (v: string | null) => (v ? new Date(v).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "—");
const time = (v: string | null) => (v ? new Date(v).getTime() : 0);

export default function Collections() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["collections"], queryFn: () => api.get<CollectionRow[]>("/collections/") });
  const pull = usePullRefresh(() => q.refetch());
  const [sort, setSort] = useState<Sort>("used");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => {
    const list = [...(q.data || [])];
    if (sort === "created") list.sort((a, b) => time(b.created_at) - time(a.created_at));
    else if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "size") list.sort((a, b) => b.article_count + b.image_count - (a.article_count + a.image_count));
    return list; // "used" is the server's own order
  }, [q.data, sort]);

  const make = async () => {
    const title = name.trim();
    if (!title) return;
    setBusy(true);
    try {
      await api.post("/collections/", { title });
      setName("");
      qc.invalidateQueries({ queryKey: ["collections"] });
    } catch (e: any) {
      toast(e.message || "Could not make that collection", { error: true });
    }
    setBusy(false);
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Collections" />
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <View style={st.new}>
          <TextInput style={st.input} value={name} onChangeText={setName} placeholder="New collection" placeholderTextColor={colors.subtle}
            onSubmitEditing={make} returnKeyType="done" accessibilityLabel="New collection" />
          <Button kind="primary" icon="plus" label="Add" small busy={busy} disabled={!name.trim() || tooLong(name, NAME_MAX)} onPress={make} />
        </View>
        <LengthHint text={name} max={NAME_MAX} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {SORTS.map(([key, label]) => <Chip key={key} label={label} on={sort === key} onPress={() => setSort(key)} />)}
        </ScrollView>
        {!q.data ? (q.error ? <ErrorBox message="Could not load your collections" onRetry={() => q.refetch()} /> : <Loading />)
          : !rows.length ? <Empty icon="bookmark" title="No collections yet" /> : rows.map((c) => (
            <Card key={c.id} onPress={() => router.push({ pathname: "/collections/[id]", params: { id: String(c.id) } })} style={st.card} testID={`collection-${c.id}`}>
              <View style={st.badge}><Icon name="folder" color={colors.primary} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.title} numberOfLines={2}>{c.title}</Text>
                <Text style={st.meta}>{countOf(c)}</Text>
                <Text style={st.meta}>{sort === "created" ? `Made ${when(c.created_at)}` : `Last used ${when(c.last_used_at || c.created_at)}`}</Text>
              </View>
              <Icon name="right" color={colors.subtle} />
            </Card>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  new: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 15.5, color: colors.text },
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  title: { color: colors.text, fontSize: 16.5, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 13.5 },
}));
