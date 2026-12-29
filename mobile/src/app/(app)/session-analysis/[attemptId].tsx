// A finished session, as the website reads it back (frontend/src/pages/
// AnalysisSessionPage.jsx with RepeatSession): the score, how far through and
// the time it took, the split as a ring, Repeat session (the questions that
// were not answered, wrong or right, as many as you like) and Review session
// (the questions again in the player, answers in), or Resume while it is
// still running; that session's topics, weakest first; and the way back to
// its study plan block. The same requests as the website.
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Donut } from "@/components/Donut";
import { Icon } from "@/components/Icon";
import { Pager } from "@/components/Pager";
import { ScreenHead } from "@/components/ScreenHead";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { Button, Card, ErrorBox, Loading, Segmented, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { questionTime, totalTime } from "@/lib/duration";
import { pageOf } from "@/lib/paging";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import { DEMO_ANALYSIS, demoRecs, STORE_DEMO } from "@/lib/storeDemo";
import type { SessionAnalysis, SessionRecs } from "@/lib/types";

// "—" when the server has no time for this sitting (lib/duration formats the rest).
const clock = (s: number | null | undefined) => (s == null ? "—" : questionTime(s));
const hours = (s: number | null | undefined) => (s == null ? "—" : totalTime(s));

type Group = "articles" | "disciplines" | "systems";

export default function SessionAnalysisScreen() {
  const colors = useColors();
  const st = useStyles();
  const { attemptId } = useLocalSearchParams<{ attemptId: string }>();
  // A sample finished session for App Store screenshots (test builds only).
  const demo = STORE_DEMO && attemptId === "demo";
  const q = useQuery({ queryKey: ["session-analysis", attemptId], queryFn: () => api.get<SessionAnalysis>(`/attempts/${attemptId}/analysis`), enabled: !demo });
  const [repeating, setRepeating] = useState(false);
  const d = demo ? DEMO_ANALYSIS : q.data;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Your performance" />
      {!d ? (q.error ? <ErrorBox message="Could not load this session" onRetry={() => q.refetch()} /> : <Loading />) : (
        <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 40 }}>
          <Text style={st.h1}>{d.title}</Text>
          {d.plan ? <PlanBar plan={d.plan} /> : null}
          <Result d={d} onRepeat={() => setRepeating(true)} />
          <Recommendations attemptId={d.attempt_id} demo={demo} />
          <Repeat d={d} open={repeating} onClose={() => setRepeating(false)} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function PlanBar({ plan }: { plan: NonNullable<SessionAnalysis["plan"]> }) {
  const st = useStyles();
  const block = (blockId: number) => router.push({ pathname: "/plan/[id]/[blockId]", params: { id: String(plan.plan_id), blockId: String(blockId) } });
  return (
    <Card style={st.plan}>
      <Text style={st.body}>Block {plan.block_position} of {plan.block_count} in <Text style={{ fontWeight: "800" }}>{plan.plan_name}</Text></Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button small label="Back to this block" onPress={() => block(plan.block_id)} />
        {plan.next_block_id ? <Button small kind="primary" label="Next block" onPress={() => block(plan.next_block_id!)} /> : null}
      </View>
    </Card>
  );
}

function Result({ d, onRepeat }: { d: SessionAnalysis; onRepeat: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const finished = !!d.completed_at || (d.total > 0 && d.answered >= d.total);
  const marked = d.graded !== false && finished;
  const timed = d.attempt_mode !== "study";
  const skipped = d.total - d.answered;
  const figures: [string, string][] = [
    [d.graded !== false && d.percent != null ? `${d.percent}%` : "—", "correct"],
    [`${d.answered}/${d.total}`, "completed"],
    ...(timed ? [[clock(d.seconds_per_question), "time per question"], [hours(d.seconds_total), "total time spent"]] as [string, string][] : []),
  ];
  return (
    <Card style={{ gap: 14 }} testID="session-result">
      {!finished ? (
        <Text style={st.note}>{d.not_started ? "Nothing answered yet." : `${d.total - d.answered} of ${d.total} questions still unanswered.`}</Text>
      ) : null}
      {/* Two to a row, set out as rows: left to wrap, they stood one to a row on a narrow iPhone. */}
      {[figures.slice(0, 2), figures.slice(2)].filter((row) => row.length).map((row) => (
        <View key={row[0][1]} style={st.figures}>
          {row.map(([value, label]) => (
            <View key={label} style={st.figure}>
              <Text style={st.figureValue}>{finished ? value : "—"}</Text>
              <Text style={st.figureLabel}>{label}</Text>
            </View>
          ))}
        </View>
      ))}
      <View style={st.donutRow}>
        <Donut correct={marked ? d.score : 0} incorrect={marked ? d.answered - d.score : 0} skipped={marked ? skipped : d.total} />
        <View style={{ gap: 6, flex: 1 }}>
          {marked ? (
            <>
              <Legend colour={colors.correctFg} text={`${d.score} correct`} />
              <Legend colour={colors.wrongFg} text={`${d.answered - d.score} incorrect`} />
            </>
          ) : <Legend colour={colors.primary} text={`${d.answered} answered`} />}
          <Legend colour={colors.border} text={`${skipped} unanswered`} />
        </View>
      </View>
      {d.completed_at ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {d.questions.length ? <Button label="Repeat session" icon="reset" onPress={onRepeat} style={{ flex: 1 }} testID="repeat-session" /> : null}
          <Button kind="primary" label="Review session" icon="eye" style={{ flex: 1 }} testID="review-session"
            onPress={() => router.push({ pathname: "/results/[attemptId]", params: { attemptId: String(d.attempt_id) } })} />
        </View>
      ) : (
        <Button kind="primary" label="Resume session" icon="play"
          onPress={() => router.push({ pathname: "/session/[quizId]", params: { quizId: String(d.quiz_id) } })} />
      )}
    </Card>
  );
}

function Legend({ colour, text }: { colour: string; text: string }) {
  const st = useStyles();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: colour }} />
      <Text style={st.body}>{text}</Text>
    </View>
  );
}

/**
 * That session's topics, weakest first: the website's Study recommendations,
 * ten to a page with its pager under them. Each tab opens on its first page.
 */
function Recommendations({ attemptId, demo }: { attemptId: number; demo?: boolean }) {
  const colors = useColors();
  const st = useStyles();
  const [group, setGroup] = useState<Group>("disciplines");
  const [page, setPage] = useState(0);
  const pick = (g: Group) => { setGroup(g); setPage(0); };
  const q = useQuery({
    queryKey: ["session-recs", attemptId, group],
    queryFn: () => api.get<SessionRecs>(`/attempts/${attemptId}/recommendations?group=${group}`),
    placeholderData: (previous) => previous, enabled: !demo,
  });
  const rows = demo ? demoRecs(group).rows : q.data?.rows;
  return (
    <Card style={{ gap: 12 }} testID="session-recommendations">
      <Text style={st.h2}>Study recommendations</Text>
      <Segmented value={group} onChange={pick} options={[["articles", "Articles"], ["disciplines", "Disciplines"], ["systems", "Systems"]]} />
      {!rows ? <Loading /> : !rows.length ? (
        <Text style={st.note}>{group === "systems" ? "None of these questions carries an organ-system keyword yet."
          : group === "articles" ? "No published article covers these questions yet." : "Nothing answered yet."}</Text>
      ) : pageOf(rows, page).map((r) => (
        <Pressable key={`${r.name}-${r.category_id ?? r.article_id ?? r.system_id}`} disabled={!r.article_id}
          onPress={() => { tap(); router.push({ pathname: "/article/[ref]", params: { ref: String(r.article_id) } }); }}
          style={({ pressed }) => [st.rec, pressed && { opacity: 0.7 }]} accessibilityRole={r.article_id ? "link" : undefined}>
          <Text style={[st.recName, r.article_id ? { color: colors.primary } : null]} numberOfLines={2}>{r.name}</Text>
          <View style={st.recTrack}><View style={[st.recFill, { width: `${r.percent}%` }]} /></View>
          <Text style={st.recScore}>{r.correct}/{r.total}</Text>
        </Pressable>
      ))}
      {rows ? <Pager page={page} count={rows.length} onPage={setPage} testID="recs-pager" /> : null}
    </Card>
  );
}

// Each outcome's key, label and colour, built once per scheme.
const useOutcomes = makeStyles((colors): [string, string, string][] => [
  ["skipped", "Not yet answered", colors.border],
  ["incorrect", "Answered incorrectly", colors.wrongFg],
  ["correct", "Answered correctly", colors.correctFg],
]);

/** Repeat session: the questions that went one way or another, as many as you like. */
function Repeat({ d, open, onClose }: { d: SessionAnalysis; open: boolean; onClose: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const outcomes = useOutcomes();
  const qc = useQueryClient();
  const toast = useToast();
  const [chosen, setChosen] = useState(() => new Set(["skipped", "incorrect"]));
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const byOutcome = useMemo(() => {
    const groups: Record<string, number[]> = { skipped: [], incorrect: [], correct: [] };
    for (const row of d.questions) (groups[row.status] ||= []).push(row.question_id);
    return groups;
  }, [d.questions]);
  const pool = outcomes.filter(([key]) => chosen.has(key)).flatMap(([key]) => byOutcome[key] || []);
  const take = Math.min(count ?? pool.length, pool.length);
  const toggle = (key: string) => {
    tap();
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key); else next.add(key);
    setChosen(next);
    setCount(null);
  };
  const start = async () => {
    setBusy(true);
    try {
      const ids = [...pool].sort(() => Math.random() - 0.5).slice(0, take);
      const made = await api.post<{ id: number }>("/questions/from-bank", {
        title: `${d.title || "Session"} (repetition)`.slice(0, 200), question_ids: ids, mode: "learning", is_repetition: true,
      });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      onClose();
      router.push({ pathname: "/session/[quizId]", params: { quizId: String(made.id) } });
    } catch (e: any) {
      toast(e.message || "Could not build that session", { error: true });
    }
    setBusy(false);
  };
  return (
    <Sheet open={open} title="Repeat this session" onClose={onClose}>
      <View style={{ padding: 16, gap: 14 }}>
        <Text style={st.blockLabel}>Include questions that were</Text>
        {outcomes.map(([key, label, colour]) => {
          const available = (byOutcome[key] || []).length;
          const on = chosen.has(key);
          return (
            <Pressable key={key} disabled={!available} onPress={() => toggle(key)} style={[st.outcome, !available && { opacity: 0.4 }]}
              accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !available }} accessibilityLabel={label}>
              <Icon name={on ? "tickFill" : "tick"} size={24} color={on ? colors.primary : colors.subtle} />
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colour }} />
              <Text style={[st.body, { flex: 1 }]}>{label}</Text>
              <Text style={st.outcomeCount}>{available}</Text>
            </Pressable>
          );
        })}
        <View style={st.countRow}>
          <Text style={st.blockLabel}>How many</Text>
          {pool.length ? <Stepper value={take} min={1} max={pool.length} step={1} label="How many questions" onChange={setCount} /> : <Text style={st.note}>None chosen</Text>}
          <Text style={st.note}>of {pool.length}</Text>
        </View>
        <Button kind="primary" icon="play" label="Start" busy={busy} disabled={!pool.length} onPress={start} testID="start-repeat" />
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 23, fontWeight: "800", letterSpacing: -0.3 },
  h2: { color: colors.text, fontSize: 18, fontWeight: "800" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  plan: { gap: 10, backgroundColor: colors.primarySoft, borderColor: colors.primaryBd },
  figures: { flexDirection: "row", gap: 10 },
  figure: { flex: 1, gap: 2 },
  figureValue: { color: colors.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  figureLabel: { color: colors.muted, fontSize: 13 },
  donutRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  rec: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  recName: { flex: 1.3, color: colors.text, fontSize: 14.5, fontWeight: "600" },
  recTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  recFill: { height: 6, backgroundColor: colors.primary },
  recScore: { width: 44, textAlign: "right", color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] },
  blockLabel: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  outcome: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  outcomeCount: { color: colors.muted, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  countRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
}));
