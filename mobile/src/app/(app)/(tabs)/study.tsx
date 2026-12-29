// Study: start something (quick picks or the builder) and your sessions.
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { Button, Card, Empty, ErrorBox, SectionTitle, useToast } from "@/components/ui";
import { Waiting } from "@/components/Skeleton";
import { api } from "@/lib/api";
import { countOf } from "@/lib/plural";
import { quickSession, type State } from "@/lib/sessions";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { SessionRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";

export default function Study() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api.get<SessionRow[]>("/quizzes/sessions") });
  const pull = usePullRefresh(() => sessions.refetch());

  const quick = async (state: State, title: string, mode: "learning" | "timed" = "learning", count = 20) => {
    try {
      const id = await quickSession(state, title, mode, count);
      qc.invalidateQueries({ queryKey: ["sessions"] });
      router.push({ pathname: "/session/[quizId]", params: { quizId: String(id) } });
    } catch (e: any) { toast(e.message, { error: true }); }
  };

  const openSession = (s: SessionRow) => {
    if (s.state === "completed" && !s.active_attempt_id && s.last_attempt_id) {
      router.push({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(s.last_attempt_id) } });
    } else {
      router.push({ pathname: "/session/[quizId]", params: { quizId: String(s.quiz_id) } });
    }
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <Text style={st.h1}>Study</Text>
        <View style={{ paddingHorizontal: gutter, gap: 10 }}>
          <Button kind="primary" icon="sliders" label="Build a session" onPress={() => router.push("/new-session")} />
          <View style={st.grid}>
            <Card style={st.tile} onPress={() => quick("unused", "20 new questions")}>
              <Icon name="sparkles" color={colors.primary} /><Text style={st.tileTitle}>New questions</Text><Text style={st.tileSub}>20, learning</Text>
            </Card>
            <Card style={st.tile} onPress={() => quick("incorrect", "Missed questions")}>
              <Icon name="reset" color={colors.danger} /><Text style={st.tileTitle}>Missed ones</Text><Text style={st.tileSub}>20, learning</Text>
            </Card>
            <Card style={st.tile} onPress={() => quick("bookmarked", "Saved questions")}>
              <Icon name="bookmark" color={colors.warnFg} /><Text style={st.tileTitle}>Saved</Text><Text style={st.tileSub}>20, learning</Text>
            </Card>
            <Card style={st.tile} onPress={() => quick("unused", "Practice exam", "timed", 40)}>
              <Icon name="timer" color={colors.ink} /><Text style={st.tileTitle}>Practice exam</Text><Text style={st.tileSub}>40, timed</Text>
            </Card>
          </View>
        </View>

        <SectionTitle title="Your sessions" right={<Button small icon="chart" label="Analysis" onPress={() => router.push("/analysis")} testID="open-analysis" />} />
        {!sessions.data && !sessions.error ? <Waiting query={sessions} /> : sessions.error && !sessions.data ? <ErrorBox message={(sessions.error as Error).message} onRetry={() => sessions.refetch()} /> :
          !sessions.data?.length ? <Empty icon="target" title="No sessions yet" /> : (
            <View style={{ paddingHorizontal: gutter, gap: 8 }}>
              {sessions.data.map((s) => {
                const done = s.state === "completed" && !s.active_attempt_id;
                const share = s.total ? Math.round((100 * s.answered) / s.total) : 0;
                return (
                  <Card key={s.quiz_id} onPress={() => openSession(s)} style={{ paddingVertical: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={[st.dot, { backgroundColor: done ? colors.correctBg : colors.primarySoft }]}>
                        <Icon name={done ? "check" : s.mode === "timed" ? "timer" : "play"} size={18} color={done ? colors.correctFg : colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={st.title} numberOfLines={1}>{s.title}</Text>
                        <Text style={st.meta}>
                          {s.mode === "timed" ? "Exam" : "Learning"} · {countOf(s.questions_count, "question")} · {done ? `${Math.round(s.last_percentage || 0)}%` : `${share}% done`}
                        </Text>
                      </View>
                      <Icon name="right" color={colors.subtle} />
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 30, fontWeight: "800", paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 12, letterSpacing: -0.4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "48%", flexGrow: 1, gap: 4 },
  tileTitle: { color: colors.text, fontSize: 15.5, fontWeight: "700", marginTop: 4 },
  tileSub: { color: colors.muted, fontSize: 13 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  title: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 13.5, marginTop: 2 },
}));
