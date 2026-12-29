// One study plan, as the website's plan page (frontend/src/pages/
// StudyPlanPage.jsx) shows it to a learner: its blocks in order, each with
// how much of its reading and its questions is done, opening the block.
import { useCallback } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { usePlan } from "@/components/PlanReading";
import { ScreenHead } from "@/components/ScreenHead";
import { Card, ErrorBox, Loading } from "@/components/ui";
import { blockState } from "@/lib/plans";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import { usePullRefresh } from "@/lib/pullRefresh";

export default function PlanScreen() {
  const colors = useColors();
  const st = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = usePlan(id);
  const pull = usePullRefresh(() => q.refetch());
  // Back from a block or a session, its ticks and progress are fresh.
  useFocusEffect(useCallback(() => { q.refetch(); }, [q.refetch])); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = q.data;
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title={plan?.name || "Study plan"} />
      {!plan ? (q.error ? <ErrorBox message="Could not load this plan" onRetry={() => q.refetch()} /> : <Loading />) : (
        <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 12, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
          {plan.description ? <Text style={st.desc}>{plan.description}</Text> : null}
          {!plan.blocks.length ? <Text style={st.meta}>This plan has no blocks yet.</Text> : plan.blocks.map((b) => {
            const read = b.articles.filter((a) => a.read).length;
            const state = blockState(b);
            return (
              <Card key={b.id} onPress={() => router.push({ pathname: "/plan/[id]/[blockId]", params: { id: String(plan.id), blockId: String(b.id) } })}
                style={[st.block, b.completed && st.done]} testID={`block-${b.id}`}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.title}>{b.title}</Text>
                  <Text style={st.meta}>
                    {b.articles.length ? `${read}/${b.articles.length} article${b.articles.length === 1 ? "" : "s"} · ` : ""}
                    {b.completed ? b.question_count : 0}/{b.question_count} question{b.question_count === 1 ? "" : "s"}
                  </Text>
                  <Text style={[st.state, b.completed ? { color: colors.correctFg } : b.quiz_id ? { color: colors.primary } : null]}>{state}</Text>
                </View>
                <Icon name={b.completed ? "tickFill" : "right"} color={b.completed ? colors.ok : colors.subtle} />
              </Card>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  desc: { color: colors.text, fontSize: 15, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 13.5 },
  block: { flexDirection: "row", alignItems: "center", gap: 12 },
  done: { borderColor: colors.correctBd },
  title: { color: colors.text, fontSize: 16.5, fontWeight: "800" },
  state: { color: colors.muted, fontSize: 13, fontWeight: "700" },
}));
