// One block of a study plan, as the website's block page (frontend/src/pages/
// StudyPlanBlockPage.jsx): its reading first, ticked as read and opened inside
// the plan, then its questions as one session — Study or Exam mode chosen
// before it starts, then Resume, Go to analysis and Sit again — and the
// previous and next blocks.
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { ReadingRow, usePlan } from "@/components/PlanReading";
import { ScreenHead } from "@/components/ScreenHead";
import { Button, Card, ErrorBox, Loading, Segmented, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { markReading } from "@/lib/plans";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { SessionRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";

type Mode = "learning" | "timed";

export default function BlockScreen() {
  const colors = useColors();
  const st = useStyles();
  const { id, blockId } = useLocalSearchParams<{ id: string; blockId: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const plan = usePlan(id);
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api.get<SessionRow[]>("/quizzes/sessions") });
  const pull = usePullRefresh(() => Promise.all([plan.refetch(), sessions.refetch()]));
  const [mode, setMode] = useState<Mode>("learning");
  const [busy, setBusy] = useState(false);
  // Back from the session or an article, the block reads its progress again.
  useFocusEffect(useCallback(() => { plan.refetch(); sessions.refetch(); }, [plan.refetch, sessions.refetch])); // eslint-disable-line react-hooks/exhaustive-deps

  const blocks = plan.data?.blocks || [];
  const index = blocks.findIndex((b) => String(b.id) === String(blockId));
  const block = index >= 0 ? blocks[index] : null;
  const prev = index > 0 ? blocks[index - 1] : null;
  const next = index >= 0 && index < blocks.length - 1 ? blocks[index + 1] : null;
  const session = block?.quiz_id ? (sessions.data || []).find((s) => s.quiz_id === block.quiz_id) : undefined;
  const state = !block?.quiz_id ? "fresh" : session?.state || (block.completed ? "completed" : "not_started");

  const openQuiz = (quizId: number, fresh = false) =>
    router.push({ pathname: "/session/[quizId]", params: { quizId: String(quizId), ...(fresh ? { fresh: "1" } : {}) } });
  const analysis = (attemptId: number) => router.push({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } });
  const toBlock = (b: { id: number }) => router.replace({ pathname: "/plan/[id]/[blockId]", params: { id: String(id), blockId: String(b.id) } });

  const start = async () => {
    if (!block) return;
    setBusy(true);
    try {
      const made = await api.post<{ id: number }>(`/study-plans/blocks/${block.id}/start?mode=${mode}`, {});
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["plan", Number(id)] });
      openQuiz(made.id);
    } catch (e: any) {
      toast(e.message || "Could not start this block", { error: true });
    }
    setBusy(false);
  };

  if (!plan.data || !block) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHead title="Block" />
        {plan.error ? <ErrorBox message="Could not load this plan" onRetry={() => plan.refetch()} />
          : plan.data ? <ErrorBox message="This block is not part of the plan." /> : <Loading />}
      </SafeAreaView>
    );
  }
  const read = block.articles.filter((a) => a.read).length;
  const total = session?.total || block.question_count;
  const answered = session?.answered || 0;

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title={block.title} />
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <Text style={st.crumb}>{plan.data.name} · Block {index + 1} of {blocks.length}</Text>

        {block.articles.length ? (
          <Card style={{ gap: 4 }} testID="block-articles">
            <View style={st.sectionHead}>
              <Text style={st.h2}>Articles</Text>
              <Text style={st.meta}>{read}/{block.articles.length} read</Text>
            </View>
            {block.articles.map((link) => (
              <ReadingRow key={link.link_id} planId={plan.data!.id} link={link}
                onToggle={() => markReading(qc, plan.data!.id, link, !link.read).catch((e) => toast(e.message || "Could not save that", { error: true }))} />
            ))}
          </Card>
        ) : null}

        <Card style={{ gap: 12 }} testID="block-session">
          <View style={st.sectionHead}>
            <Text style={st.h2}>Questions</Text>
            {state !== "fresh" && session ? <Text style={st.tag}>{session.mode === "learning" ? "Study mode" : "Exam mode"}</Text> : null}
          </View>
          {block.question_count === 0 ? <Text style={st.meta}>No questions in this block yet.</Text> : (
            <>
              {/* The mode is chosen before the session exists; after, it is a fact about it. */}
              {state === "fresh" ? <Segmented value={mode} onChange={setMode} options={[["learning", "Study mode"], ["timed", "Exam mode"]]} /> : null}
              <View style={{ gap: 6 }}>
                <View style={st.track}><View style={[st.fill, state === "completed" && { backgroundColor: colors.ok }, { width: `${total ? (100 * answered) / total : 0}%` }]} /></View>
                <Text style={st.meta}>
                  {answered}/{total} answered
                  {state === "completed" && session?.last_percentage != null ? ` · ${Math.round(session.last_percentage)}% correct` : ""}
                </Text>
              </View>
              {state === "fresh" ? <Button kind="primary" icon="play" label="Start" busy={busy} onPress={start} testID="start-block" /> : null}
              {state === "not_started" ? <Button kind="primary" icon="play" label="Start" onPress={() => openQuiz(block.quiz_id!)} testID="start-block" /> : null}
              {state === "in_progress" ? (
                <View style={st.actions}>
                  {session?.last_attempt_id ? <Button label="Go to analysis" icon="chart" onPress={() => analysis(session.last_attempt_id!)} style={{ flex: 1 }} /> : null}
                  <Button kind="primary" icon="play" label="Resume" onPress={() => openQuiz(block.quiz_id!)} style={{ flex: 1 }} testID="resume-block" />
                </View>
              ) : null}
              {state === "completed" ? (
                <View style={st.actions}>
                  <Button label="Sit again" icon="reset" onPress={() => openQuiz(block.quiz_id!, true)} style={{ flex: 1 }} />
                  {session?.last_attempt_id
                    ? <Button kind="primary" label="Go to analysis" icon="chart" onPress={() => analysis(session.last_attempt_id!)} style={{ flex: 1 }} testID="block-analysis" />
                    : <Button kind="primary" label="Open" onPress={() => openQuiz(block.quiz_id!)} style={{ flex: 1 }} />}
                </View>
              ) : null}
            </>
          )}
        </Card>
      </ScrollView>
      <View style={st.foot}>
        <View style={st.footIn}>
          <Button small icon="left" label="Previous" disabled={!prev} onPress={() => prev && toBlock(prev)} style={{ flex: 1 }} />
          <Button small label="Next block" disabled={!next} onPress={() => next && toBlock(next)} style={{ flex: 1 }} testID="next-block" />
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  crumb: { color: colors.muted, fontSize: 13.5, fontWeight: "600" },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  h2: { color: colors.text, fontSize: 18, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 13.5 },
  tag: { color: colors.primary, backgroundColor: colors.primarySoft, fontSize: 12.5, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: "hidden" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  fill: { height: 6, backgroundColor: colors.primary },
  actions: { flexDirection: "row", gap: 10 },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, flexDirection: "row", gap: 10, padding: 12 },
}));
