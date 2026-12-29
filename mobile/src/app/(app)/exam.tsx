// Studying for: the exam this account is on. Every exam is its own bank,
// library and decks (docs/internals/exams.md), so switching starts the app afresh.
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { Card, Loading, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { flush } from "@/lib/outbox";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { ExamList } from "@/lib/types";

export default function ExamPicker() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const q = useQuery({ queryKey: ["exams"], queryFn: () => api.get<ExamList>("/exams/") });

  const choose = async (id: number, name: string) => {
    if (busy !== null || id === q.data?.active_exam_id) return;
    setBusy(id);
    try {
      // Answers still waiting to go belong to the exam they were given in.
      await flush();
      await api.put("/exams/active", { exam_id: id });
      await qc.resetQueries();
      toast(`Studying for ${name}`);
      router.back();
    } catch (e: any) {
      toast(e.message, { error: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.h1}>Studying for</Text>
      </View>
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 10 }}>
        {q.isLoading ? <Loading /> : (q.data?.exams || []).map((e) => {
          const current = e.id === q.data?.active_exam_id;
          const empty = !e.question_count;
          return (
            <Card key={e.id} onPress={empty ? undefined : () => choose(e.id, e.name)}
              style={[st.row, current && st.on, empty && { opacity: 0.55 }]}>
              <View style={{ flex: 1 }}>
                <Text style={st.name}>{e.name}</Text>
                <Text style={st.sub}>
                  {empty ? "No questions yet" : `${e.question_count.toLocaleString()} questions`}
                  {e.is_active === 0 ? " · Hidden" : ""}
                </Text>
              </View>
              {busy === e.id ? <ActivityIndicator color={colors.primary} /> : current ? <Icon name="tick" color={colors.primary} /> : null}
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h1: { color: colors.text, fontSize: 21, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  on: { borderColor: colors.primary, borderWidth: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: 13.5, marginTop: 2 },
}));
