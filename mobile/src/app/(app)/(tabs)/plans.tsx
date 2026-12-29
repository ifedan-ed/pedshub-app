// Plans: the study plans, as the website lists them (frontend/src/pages/
// StudyPlansPage.jsx): each with its blocks, questions and exam, and how many
// blocks you have done. Making and editing plans stays on the website.
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Card, Empty, ErrorBox } from "@/components/ui";
import { Waiting } from "@/components/Skeleton";
import { api } from "@/lib/api";
import { countOf } from "@/lib/plural";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { StudyPlanRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";

export default function Plans() {
  const colors = useColors();
  const st = useStyles();
  const q = useQuery({ queryKey: ["plans"], queryFn: () => api.get<StudyPlanRow[]>("/study-plans/") });
  const pull = usePullRefresh(() => q.refetch());
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <Text style={st.h1}>Study plans</Text>
        {!q.data ? (q.error ? <ErrorBox message="Could not load study plans" onRetry={() => q.refetch()} /> : <Waiting query={q} />)
          : !q.data.length ? <Empty icon="clipboard" title="No study plans yet" /> : (
            <View style={{ paddingHorizontal: gutter, gap: 12 }}>
              {q.data.map((p) => (
                <Card key={p.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: String(p.id) } })} style={{ gap: 6 }} testID={`plan-${p.id}`}>
                  <View style={st.head}>
                    <Text style={st.name}>{p.name}</Text>
                    {p.kind === "mixed" ? <Text style={st.tag}>mixed</Text> : null}
                    {!p.is_published ? <Text style={[st.tag, st.draft]}>draft</Text> : null}
                  </View>
                  {p.description ? <Text style={st.desc} numberOfLines={3}>{p.description}</Text> : null}
                  <Text style={st.meta}>
                    {countOf(p.block_count, "block")} · {countOf(p.question_count, "question")}{p.exam_name ? ` · ${p.exam_name}` : ""}
                  </Text>
                  {p.block_count > 0 ? (
                    <View style={{ gap: 4 }}>
                      <View style={st.track}><View style={[st.fill, { width: `${Math.round((100 * p.blocks_completed) / p.block_count)}%` }]} /></View>
                      <Text style={st.meta}>{p.blocks_completed} of {p.block_count} blocks done</Text>
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 30, fontWeight: "800", paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 12, letterSpacing: -0.4 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  name: { color: colors.text, fontSize: 18, fontWeight: "800", flexShrink: 1 },
  tag: { color: colors.primary, backgroundColor: colors.primarySoft, fontSize: 12, fontWeight: "700", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  draft: { color: colors.muted, backgroundColor: colors.bg },
  desc: { color: colors.text, fontSize: 14.5, lineHeight: 20 },
  meta: { color: colors.muted, fontSize: 13.5 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  fill: { height: 6, backgroundColor: colors.ok },
}));
