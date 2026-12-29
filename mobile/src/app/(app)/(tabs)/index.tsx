// Home: where you are and the quickest way back in, with the session the
// website prepares for you (Ready for you). Search sits at the top: a field
// that opens the search screen (also in More), not a search of its own.
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { ReadyForYou } from "@/components/ReadyForYou";
import { Bone } from "@/components/Skeleton";
import { StatInfo } from "@/components/StatInfo";
import { Button, Card, SectionTitle, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { quickSession, type State } from "@/lib/sessions";
import { STAT_INFO } from "@/lib/statInfo";
import { todayCounts } from "@/lib/study";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { ArticleRow, Dashboard, ExamList, Me, SessionRow } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const pct = (n: number | null | undefined) => `${Math.round(n || 0)}%`;

/** One progress tile: the figure, its label, and the ⓘ that says how it is counted. */
function Stat({ value, label, info }: { value: string; label: string; info: string }) {
  const st = useStyles();
  return (
    <Card style={st.stat}>
      <Text style={st.statNum}>{value}</Text>
      <View style={st.statLabelRow}>
        <Text style={st.statLabel}>{label}</Text>
        <StatInfo label={label} text={info} />
      </View>
    </Card>
  );
}

export default function Home() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me") });
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Dashboard>("/attempts/stats/dashboard") });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api.get<SessionRow[]>("/quizzes/sessions") });
  const due = useQuery({ queryKey: ["queue-summary"], queryFn: () => todayCounts(new Date().getTimezoneOffset()) });
  const recent = useQuery({ queryKey: ["articles-recent"], queryFn: () => api.get<ArticleRow[]>("/articles/recent") });
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => api.get<ExamList>("/exams/") });
  // Sessions are built for an exam, so the first thing to settle is which.
  const unchosen = !!exams.data?.exams.length && !exams.data.active_exam_id;
  const pull = usePullRefresh(() => qc.invalidateQueries());
  const open = (sessions.data || []).filter((s) => s.state === "in_progress" || s.active_attempt_id).slice(0, 3);
  const d = dash.data;
  const seen = d && d.bank_total ? (100 * d.questions_seen) / d.bank_total : 0;
  const correct = d && d.questions_seen ? (100 * d.questions_correct) / d.questions_seen : 0;
  const c = due.data?.counts;
  const dueNow = c ? c.learning + c.review + c.new : 0;
  const first = (me.data?.name || "").split(" ")[0];

  const quick = async (state: State, label: string) => {
    try {
      const id = await quickSession(state, label);
      qc.invalidateQueries({ queryKey: ["sessions"] });
      router.push({ pathname: "/session/[quizId]", params: { quizId: String(id) } });
    } catch (e: any) { toast(e.message, { error: true }); }
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <View style={st.head}>
          <Text style={st.hello}>{greeting()}{first ? `, ${first}` : ""}</Text>
          {/* Looks like the search screen's own field, so the tap lands where it seems to. */}
          <Pressable onPress={() => router.push("/search")} testID="home-search" accessibilityRole="button" accessibilityLabel="Search PedsHub"
            style={({ pressed }) => [st.search, pressed && { opacity: 0.7 }]}>
            <Icon name="search" size={18} color={colors.subtle} />
            <Text style={st.searchText} numberOfLines={1}>Search PedsHub</Text>
          </Pressable>
        </View>

        {unchosen ? (
          <View style={{ paddingHorizontal: gutter }}>
            <Button kind="primary" icon="target" label="Choose what you’re studying for" onPress={() => router.push("/exam")} />
          </View>
        ) : null}

        {open.length ? (
          <>
            <SectionTitle title="Continue" />
            <View style={{ paddingHorizontal: gutter, gap: 10 }}>
              {open.map((s) => (
                <Card key={s.quiz_id} onPress={() => router.push({ pathname: "/session/[quizId]", params: { quizId: String(s.quiz_id) } })}>
                  <View style={st.row}>
                    <View style={st.badge}><Icon name={s.mode === "timed" ? "timer" : "target"} color={colors.primary} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={st.title} numberOfLines={1}>{s.title}</Text>
                      <Text style={st.meta}>{s.mode === "timed" ? "Exam" : "Learning"} · {pct(s.total ? (100 * s.answered) / s.total : 0)} done</Text>
                    </View>
                    <Icon name="right" color={colors.subtle} />
                  </View>
                  <View style={st.bar}><View style={[st.barFill, { width: `${s.total ? (100 * s.answered) / s.total : 0}%` }]} /></View>
                </Card>
              ))}
            </View>
          </>
        ) : null}

        <SectionTitle title="Ready for you" />
        <ReadyForYou />

        <SectionTitle title="Start studying" />
        <View style={{ paddingHorizontal: gutter, gap: 10 }}>
          <Button kind="primary" icon="play" label="20 new questions" onPress={() => quick("unused", "20 new questions")} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button icon="reset" label="Missed ones" onPress={() => quick("incorrect", "Missed questions")} style={{ flex: 1 }} />
            <Button icon="sliders" label="Custom" onPress={() => router.push("/new-session")} style={{ flex: 1 }} />
          </View>
        </View>

        <SectionTitle title="Flashcards" />
        <View style={{ paddingHorizontal: gutter }}>
          <Card onPress={() => router.push(dueNow ? "/review" : "/cards")}>
            <View style={st.row}>
              <View style={[st.badge, { backgroundColor: colors.okSoft }]}><Icon name="cards" color={colors.ok} /></View>
              {/* Until the counts are known (nothing saved yet), placeholders:
                  "Nothing due right now" before they are known was untrue. */}
              {!c && !due.error ? (
                <View style={{ flex: 1, gap: 8 }}>
                  <Bone style={{ height: 15, width: "62%" }} />
                  <Bone style={{ height: 12, width: "44%" }} />
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <Text style={st.title}>{dueNow ? `${dueNow} card${dueNow === 1 ? "" : "s"} to review` : "Nothing due right now"}</Text>
                  <Text style={st.meta}>{dueNow ? "Tap to review them now" : c?.done_today ? "All done for today" : "Add decks in the Cards tab"}</Text>
                </View>
              )}
              <Icon name="right" color={colors.subtle} />
            </View>
          </Card>
        </View>

        {d ? (
          <>
            <SectionTitle title="Your progress" />
            <View style={st.stats}>
              <Stat value={pct(seen)} label="of the bank seen" info={STAT_INFO.bankSeen} />
              <Stat value={pct(correct)} label="answered correctly" info={STAT_INFO.answeredCorrectly} />
              <Stat value={pct(d.average_score)} label="average session" info={STAT_INFO.averageSession} />
            </View>
          </>
        ) : !dash.error ? (
          // The tiles' places while the numbers are on their way.
          <>
            <SectionTitle title="Your progress" />
            <View style={st.stats} testID="progress-skeleton">
              {[0, 1, 2].map((i) => (
                <Card key={i} style={[st.stat, { gap: 8 }]}>
                  <Bone style={{ height: 24, width: "55%" }} />
                  <Bone style={{ height: 11, width: "85%" }} />
                </Card>
              ))}
            </View>
          </>
        ) : null}

        {recent.data?.length ? (
          <>
            <SectionTitle title="Recent reading" />
            <View style={{ paddingHorizontal: gutter, gap: 8 }}>
              {recent.data.slice(0, 5).map((a) => (
                <Card key={a.id} onPress={() => router.push({ pathname: "/article/[ref]", params: { ref: String(a.id) } })} style={{ paddingVertical: 12 }}>
                  <View style={st.row}>
                    <Icon name="book" color={colors.primary} />
                    <Text style={[st.title, { flex: 1 }]} numberOfLines={2}>{a.title}</Text>
                    <Icon name="right" color={colors.subtle} />
                  </View>
                </Card>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { paddingHorizontal: gutter, paddingTop: 14 },
  hello: { color: colors.text, fontSize: 27, fontWeight: "800", letterSpacing: -0.4 },
  // The search screen's field (app/(app)/search.tsx `search`), full width.
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, marginTop: 14 },
  searchText: { flex: 1, color: colors.subtle, fontSize: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 14, marginTop: 2 },
  bar: { height: 5, borderRadius: 3, backgroundColor: colors.strong, marginTop: 12, overflow: "hidden" },
  barFill: { height: 5, backgroundColor: colors.primary },
  stats: { flexDirection: "row", gap: 10, paddingHorizontal: gutter },
  stat: { flex: 1, paddingVertical: 14, paddingHorizontal: 10 },
  statNum: { color: colors.text, fontSize: 24, fontWeight: "800" },
  statLabelRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  statLabel: { color: colors.muted, fontSize: 12.5, flexShrink: 1 },
}));
