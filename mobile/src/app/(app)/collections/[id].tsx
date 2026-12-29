// One collection, as the website opens it: its articles (opened to read) and
// its images (opened in the figure viewer), each taken out with ✕; renamed or
// deleted from ⋯.
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { AuthImage } from "@/components/Figure";
import { Icon } from "@/components/Icon";
import { ScreenHead } from "@/components/ScreenHead";
import { itemPath } from "@/components/SaveToCollection";
import { Sheet, SheetAction, useAfterClose } from "@/components/Sheet";
import { Button, Card, ErrorBox, Loading, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { CollectionArticle, CollectionImage, CollectionRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";
import { LengthHint, tooLong } from "@/components/LengthHint";

/** The longest name the server takes for a collection. */
const NAME_MAX = 200;

export default function CollectionScreen() {
  const colors = useColors();
  const st = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ["collections"], queryFn: () => api.get<CollectionRow[]>("/collections/") });
  const articles = useQuery({ queryKey: ["collection", Number(id), "articles"], queryFn: () => api.get<CollectionArticle[]>(`/collections/${id}/articles`) });
  const images = useQuery({ queryKey: ["collection", Number(id), "images"], queryFn: () => api.get<CollectionImage[]>(`/collections/${id}/images`) });
  const row = list.data?.find((c) => String(c.id) === String(id));
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState(false);
  // Rename opens once the menu has gone (iOS shows one popup at a time).
  const after = useAfterClose();
  const [name, setName] = useState("");

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["collection", Number(id)] }),
    qc.invalidateQueries({ queryKey: ["collections"] }),
    qc.invalidateQueries({ queryKey: ["collections-holding"] }),
  ]);
  const pull = usePullRefresh(refresh);
  const takeOut = async (kind: "articles" | "images", itemId: number) => {
    tap();
    try {
      await api.del(itemPath(kind, id, itemId));
      refresh();
    } catch (e: any) { toast(e.message || "Could not take that out", { error: true }); }
  };
  const rename = async () => {
    const title = name.trim();
    if (!title) return;
    try {
      await api.patch(`/collections/${id}`, { title });
      setNaming(false);
      refresh();
    } catch (e: any) { toast(e.message || "Could not rename it", { error: true }); }
  };
  const remove = () => {
    setMenu(false);
    Alert.alert("Delete this collection?", row?.title, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          await api.del(`/collections/${id}`);
          refresh();
          router.back();
        } catch (e: any) { toast(e.message || "Could not delete it", { error: true }); }
      } },
    ]);
  };

  const loading = !articles.data || !images.data;
  const empty = !loading && !articles.data!.length && !images.data!.length;
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title={row?.title || "Collection"} right={
        <Pressable onPress={() => { tap(); setMenu(true); }} style={st.iconBtn} accessibilityLabel="More actions"><Icon name="more" /></Pressable>
      } />
      {articles.error || images.error ? <ErrorBox message="Could not open this collection" onRetry={refresh} /> : loading ? <Loading /> : (
        <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 12, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
          {empty ? <Text style={st.meta}>Nothing saved here yet.</Text> : null}
          {articles.data!.length ? (
            <Card style={{ gap: 2 }} testID="collection-articles">
              <Text style={st.h2}>Articles</Text>
              {articles.data!.map((a) => (
                <View key={a.id} style={st.row}>
                  <Pressable onPress={() => { tap(); router.push({ pathname: "/article/[ref]", params: { ref: String(a.id) } }); }}
                    style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.7 }]} accessibilityRole="link">
                    <Text style={st.link}>{a.title}</Text>
                  </Pressable>
                  {a.status !== "published" ? <Text style={st.tag}>Draft</Text> : null}
                  <Pressable onPress={() => takeOut("articles", a.id)} hitSlop={8} style={st.drop} accessibilityLabel={`Take ${a.title} out`}>
                    <Icon name="x" size={18} color={colors.muted} />
                  </Pressable>
                </View>
              ))}
            </Card>
          ) : null}
          {images.data!.length ? (
            <Card style={{ gap: 10 }} testID="collection-images">
              <Text style={st.h2}>Images</Text>
              {images.data!.map((m) => (
                <View key={m.id} style={{ gap: 6 }}>
                  <AuthImage path={m.path} alt={m.title || m.caption} aspect={m.width && m.height ? m.width / m.height : undefined} />
                  <View style={st.row}>
                    <Text style={[st.meta, { flex: 1 }]} numberOfLines={2}>{m.title || m.caption}</Text>
                    <Pressable onPress={() => takeOut("images", m.id)} hitSlop={8} style={st.drop} accessibilityLabel={`Take image ${m.id} out`}>
                      <Icon name="x" size={18} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
        </ScrollView>
      )}

      <Sheet open={menu} title={row?.title || "Collection"} onClose={() => setMenu(false)} onClosed={after.closed}>
        <View style={{ paddingVertical: 6 }}>
          <SheetAction icon="edit" label="Rename" onPress={() => { setMenu(false); setName(row?.title || ""); after.then(() => setNaming(true)); }} />
          <SheetAction icon="trash" label="Delete collection" danger onPress={remove} />
        </View>
      </Sheet>
      <Sheet open={naming} title="Rename" onClose={() => setNaming(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          <TextInput style={st.input} value={name} onChangeText={setName} autoFocus onSubmitEditing={rename}
            returnKeyType="done" accessibilityLabel="Collection name" />
          <LengthHint text={name} max={NAME_MAX} />
          <Button kind="primary" label="Save" disabled={!name.trim() || tooLong(name, NAME_MAX)} onPress={rename} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h2: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 4 },
  meta: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  link: { color: colors.primary, fontSize: 15.5, fontWeight: "600" },
  tag: { color: colors.muted, fontSize: 12, fontWeight: "700", backgroundColor: colors.bg, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  drop: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  input: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 15.5, color: colors.text },
}));
