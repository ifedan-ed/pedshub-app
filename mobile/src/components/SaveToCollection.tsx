// Saving an article or an image to your collections, as the website's
// ArticleSaveButton and ImageFigure's Save: the button filled when it is in
// one, and a sheet with every collection as a toggle and a new one made and
// saved into at once.
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { makeStyles, useColors } from "@/lib/theme";
import type { CollectionRow } from "@/lib/types";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { Button, Loading, tap, useToast } from "./ui";
import { LengthHint, tooLong } from "@/components/LengthHint";

/** The longest name the server takes for a collection. */
const NAME_MAX = 200;

type Kind = "articles" | "images";
const holding = (kind: Kind, id: number) => (kind === "articles" ? `/collections/for-article/${id}` : `/collections/for-image/${id}`);
/** One saved item in one collection: what PUT keeps and DELETE takes out. */
export const itemPath = (kind: Kind, collectionId: number | string, id: number) =>
  (kind === "articles" ? `/collections/${collectionId}/articles/${id}` : `/collections/${collectionId}/images/${id}`);

/** The bookmark that opens the sheet: filled when the item is in a collection. */
export function SaveButton({ kind, id, color }: { kind: Kind; id: number; color?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [open, setOpen] = useState(false);
  const held = useQuery({ queryKey: ["collections-holding", kind, id], queryFn: () => api.get<{ collection_ids: number[] }>(holding(kind, id)) });
  const saved = !!held.data?.collection_ids.length;
  return (
    <>
      <Pressable onPress={() => { tap(); setOpen(true); }} style={st.btn} accessibilityRole="button" testID={`save-${kind}`}
        accessibilityLabel={saved ? "Saved to a collection" : "Save to a collection"}>
        <Icon name={saved ? "bookmarkFill" : "bookmark"} size={22} color={saved ? colors.primary : color ?? colors.text} />
      </Pressable>
      <SaveSheet kind={kind} id={id} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SaveSheet({ kind, id, open, onClose }: { kind: Kind; id: number; open: boolean; onClose: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["collections-holding", kind, id];
  const held = useQuery({ queryKey: key, queryFn: () => api.get<{ collection_ids: number[] }>(holding(kind, id)) });
  const list = useQuery({ queryKey: ["collections"], queryFn: () => api.get<CollectionRow[]>("/collections/"), enabled: open });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const ids = held.data?.collection_ids || [];

  const setHeld = (next: number[]) => qc.setQueryData(key, { collection_ids: next });
  const toggle = async (collectionId: number) => {
    tap();
    const already = ids.includes(collectionId);
    setHeld(already ? ids.filter((x) => x !== collectionId) : [...ids, collectionId]);
    try {
      if (already) await api.del(itemPath(kind, collectionId, id));
      else await api.put(itemPath(kind, collectionId, id), {});
    } catch (e: any) {
      setHeld(ids);
      toast(e.message || "Could not save that", { error: true });
    }
    qc.invalidateQueries({ queryKey: ["collections"] });
    qc.invalidateQueries({ queryKey: ["collection", collectionId] });
  };
  const make = async () => {
    const title = name.trim();
    if (!title) return;
    setBusy(true);
    try {
      const made = await api.post<CollectionRow>("/collections/", { title });
      await api.put(itemPath(kind, made.id, id), {});
      setHeld([...ids, made.id]);
      setName("");
      qc.invalidateQueries({ queryKey: ["collections"] });
    } catch (e: any) {
      toast(e.message || "Could not make that collection", { error: true });
    }
    setBusy(false);
  };

  return (
    <Sheet open={open} title="Save to a collection" onClose={onClose}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 4 }}>
        {!list.data ? <Loading /> : list.data.map((c) => {
          const on = ids.includes(c.id);
          return (
            <Pressable key={c.id} onPress={() => toggle(c.id)} style={st.row} accessibilityRole="checkbox"
              accessibilityState={{ checked: on }} accessibilityLabel={c.title}>
              <Icon name={on ? "tickFill" : "tick"} size={24} color={on ? colors.primary : colors.subtle} />
              <Text style={st.title} numberOfLines={1}>{c.title}</Text>
            </Pressable>
          );
        })}
        <View style={st.new}>
          <TextInput style={st.input} value={name} onChangeText={setName} placeholder="New collection" placeholderTextColor={colors.subtle}
            onSubmitEditing={make} returnKeyType="done" accessibilityLabel="New collection" testID="new-collection" />
          <Button kind="primary" label="Add" small busy={busy} disabled={!name.trim() || tooLong(name, NAME_MAX)} onPress={make} />
        </View>
        <LengthHint text={name} max={NAME_MAX} />
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  btn: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "600" },
  new: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  input: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 15.5, color: colors.text },
}));
