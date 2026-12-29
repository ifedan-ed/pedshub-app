// Your performance analysis, as the website's (frontend/src/pages/AnalysisPage.jsx
// with CategoryPerformance and LineChart): Performance (your score, against
// everyone else, over time, the answers two ways, completion, by category),
// Recommendations (the topics to work on, by article, system or discipline,
// each with its reading and its practice) and Session analysis (your
// sessions, each opening its own analysis). The same requests as the website.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Donut } from "@/components/Donut";
import { Icon } from "@/components/Icon";
import { LineChart } from "@/components/LineChart";
import { Pager } from "@/components/Pager";
import { ScreenHead } from "@/components/ScreenHead";
import { Sheet } from "@/components/Sheet";
import { Button, Card, ErrorBox, Loading, Segmented, tap } from "@/components/ui";
import { api } from "@/lib/api";
import { questionTime, totalTime } from "@/lib/duration";
import { pageOf } from "@/lib/paging";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { AnswerSplit, CategoryScores, Completion, FocusArea, OverTime, Readiness, Recommendations, SessionRow } from "@/lib/types";

type Tab = "performance" | "recommendations" | "session";
type Group = "articles" | "systems" | "disciplines";

const STATUS: Record<string, string> = { focus: "Focus area", proficient: "Proficient", no_data: "No data yet" };
const RANGES: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "3 months"], ["all", "All time"]];

// "—" until there is a time to show (none yet is 0 here); lib/duration formats the rest.
const clock = (s: number | null | undefined) => (s ? questionTime(s) : "—");
const hours = (s: number | null | undefined) => (s ? totalTime(s) : "—");

/** The builder, set up as the website's links set it (adaptive, a count, a topic). */
function build(params: Record<string, string>) {
  tap();
  router.push({ pathname: "/new-session", params });
}

export default function Analysis() {
  const colors = useColors();
  const st = useStyles();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const [tab, setTab] = useState<Tab>(view === "performance" || view === "session" ? view : "recommendations");
  const [group, setGroup] = useState<Group>("articles");
  const rec = useQuery({
    queryKey: ["recommendations", group],
    queryFn: () => api.get<Recommendations>(`/study-tools/recommendations?group=${group}`),
    placeholderData: (previous) => previous,
  });
  const d = rec.data;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Analysis" />
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 40 }}>
        <Text style={st.h1}>Your performance analysis{d?.exam_name ? <Text style={{ color: colors.primary }}> for {d.exam_name}</Text> : null}</Text>
        <Segmented value={tab} onChange={setTab} options={[["performance", "Performance"], ["recommendations", "Topics"], ["session", "Sessions"]]} />
        {rec.error && !d ? <ErrorBox message="Could not load your analysis" onRetry={() => rec.refetch()} />
          : !d ? <Loading />
          : tab === "session" ? <Sessions latest={d.last_attempt_id} />
          : (
            <>
              <Summary d={d} />
              <NextStep />
              {tab === "recommendations" ? <Topics d={d} group={group} onGroup={setGroup} /> : <Performance />}
            </>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Summary({ d }: { d: Recommendations }) {
  const st = useStyles();
  return (
    <View style={st.tiles}>
      <Tile value={d.unlocked && d.overall_accuracy != null ? `${d.overall_accuracy}%` : "—"} label="Overall accuracy"
        sub={!d.unlocked ? `Unlocks after ${d.answers_needed} more answers` : undefined} />
      <Tile value={`${d.unique_questions_seen}`} of={`/${d.bank_total}`} label="Questions seen" />
      <Tile value={`${d.total_answered}`} label="Answers recorded" />
      <Tile value={`${d.focus_areas.filter((r) => r.is_focus_area).length}`} label="Focus areas" />
    </View>
  );
}

function Tile({ value, of, label, sub }: { value: string; of?: string; label: string; sub?: string }) {
  const st = useStyles();
  return (
    <Card style={st.tile}>
      <Text style={st.tileValue}>{value}{of ? <Text style={st.tileOf}>{of}</Text> : null}</Text>
      <Text style={st.tileLabel}>{label}</Text>
      {sub ? <Text style={st.tileSub}>{sub}</Text> : null}
    </Card>
  );
}

function NextStep() {
  const st = useStyles();
  const [count, setCount] = useState("10");
  return (
    <Card style={st.panel} testID="next-step">
      <Text style={st.h2}>Next step: adaptive session</Text>
      <Segmented value={count} onChange={setCount} options={[["5", "5"], ["10", "10"], ["15", "15"], ["20", "20"], ["30", "30"]]} />
      <Button kind="primary" icon="play" label="Start adaptive session" onPress={() => build({ adaptive: "1", count })} />
    </Card>
  );
}

function Topics({ d, group, onGroup }: { d: Recommendations; group: Group; onGroup: (g: Group) => void }) {
  const st = useStyles();
  const [page, setPage] = useState(0);
  const areas = d.focus_areas;
  return (
    <View style={{ gap: 12 }}>
      {!d.unlocked ? (
        <Card style={st.locked}>
          <Text style={st.lockedTitle}>Readiness is still locked</Text>
          <Text style={st.body}>Answer {d.answers_needed} more question{d.answers_needed === 1 ? "" : "s"} to unlock it.</Text>
        </Card>
      ) : null}
      <Segmented value={group} onChange={(g) => { onGroup(g); setPage(0); }} options={[["articles", "Articles"], ["systems", "Systems"], ["disciplines", "Disciplines"]]} />
      {group === "systems" && d.grouped_total < d.bank_total
        ? <Text style={st.note}>Systems covers {d.grouped_total} of {d.bank_total} questions.</Text> : null}
      {!areas.length ? <Text style={st.note}>No categorised questions yet.</Text> : pageOf(areas, page).map((row) => <FocusRow key={String(row.key)} row={row} group={group} />)}
      <Pager layout="end" page={page} count={areas.length} onPage={setPage} />
    </View>
  );
}

function FocusRow({ row, group }: { row: FocusArea; group: Group }) {
  const colors = useColors();
  const st = useStyles();
  const [open, setOpen] = useState(false);
  const seen = row.available ? Math.min(100, (row.seen_questions / row.available) * 100) : 0;
  const right = row.answered ? (row.correct / row.answered) * 100 : 0;
  const hinted = row.answered ? ((row.correct_with_hints || 0) / row.answered) * 100 : 0;
  const metric = row.readiness != null ? `${row.readiness}%` : row.accuracy != null ? `${row.accuracy}%` : "—";
  // The topic's own questions: an article's, a system's or a discipline's.
  const practise = () => build(row.system_id ? { system: String(row.system_id), count: "10" }
    : row.article_id && group === "articles" ? { article: String(row.article_id), count: "10" }
      : { category: String(row.category_id), count: "10" });
  return (
    <Card style={[st.focus, row.is_focus_area && st.focusOn]}>
      <Pressable onPress={() => { tap(); setOpen(!open); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ gap: 8 }}>
        <View style={st.focusHead}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.focusName}>{row.name}</Text>
            {row.parent_name ? <Text style={st.note}>{row.parent_name}</Text> : null}
          </View>
          <Icon name={open ? "down" : "right"} size={18} color={colors.subtle} />
        </View>
        <View style={st.focusMetrics}>
          <Metric value={metric} label={row.readiness != null ? "Readiness" : "Accuracy"} />
          <Metric value={`${row.relevance}%`} label={row.relevance_source === "blueprint" ? "Of the exam" : "Of the bank"} />
          <Text style={[st.status, row.status === "focus" ? st.statusFocus : row.status === "proficient" ? st.statusOk : null]}>
            {row.is_focus_area ? "Focus area" : STATUS[row.status] || row.status}
          </Text>
        </View>
      </Pressable>
      {open ? (
        <View style={{ gap: 12, marginTop: 6 }}>
          <View style={{ gap: 6 }}>
            <Text style={st.blockLabel}>Questions completed</Text>
            <Text style={st.blockValue}>{row.seen_questions}/{row.available}</Text>
            <View style={st.bar}><View style={[st.seg, { width: `${seen}%`, backgroundColor: colors.primary }]} /></View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={st.blockLabel}>Answered correctly</Text>
            <Text style={st.blockValue}>{row.answered ? `${row.accuracy}% (${row.correct} out of ${row.answered})` : "Not attempted"}</Text>
            <View style={st.bar}>
              {row.answered ? (
                <>
                  <View style={[st.seg, { width: `${right - hinted}%`, backgroundColor: colors.correctFg }]} />
                  <View style={[st.seg, { width: `${hinted}%`, backgroundColor: colors.correctBd }]} />
                  <View style={[st.seg, { width: `${100 - right}%`, backgroundColor: colors.wrongFg }]} />
                </>
              ) : null}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={st.blockLabel}>Recommended next step</Text>
            {row.article_id ? (
              <Button label={`Read ${row.article_title || "the article"}`} icon="book"
                onPress={() => router.push({ pathname: "/article/[ref]", params: { ref: String(row.article_id) } })} />
            ) : null}
            <Button kind="primary" label="Practise this topic" icon="play" onPress={practise} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  const st = useStyles();
  return (
    <View>
      <Text style={st.metricValue}>{value}</Text>
      <Text style={st.metricLabel}>{label}</Text>
    </View>
  );
}

function Performance() {
  return (
    <View style={{ gap: 14 }}>
      <ReadinessCards />
      <OverTimeCard />
      <SplitCard />
      <CompletionCard />
      <ByCategory />
    </View>
  );
}

function ReadinessCards() {
  const colors = useColors();
  const st = useStyles();
  const q = useQuery({ queryKey: ["readiness"], queryFn: () => api.get<Readiness>("/study-tools/readiness") });
  const d = q.data;
  if (!d) return q.error ? <ErrorBox message="Could not load your readiness" onRetry={() => q.refetch()} /> : null;
  const peer = d.peer;
  const level = Math.abs(peer.delta ?? 0) < 2;
  const ahead = (peer.delta ?? 0) > 0;
  return (
    <View style={st.tiles}>
      <Card style={st.tile}>
        <Text style={st.blockLabel}>Your score</Text>
        <Text style={st.big}>{d.unlocked ? `${d.score}%` : "—"}</Text>
        <Text style={st.tileSub}>{d.unlocked ? "Your latest answer to each question" : `Answer ${d.answers_needed} more to unlock`}</Text>
      </Card>
      <Card style={st.tile}>
        <Text style={st.blockLabel}>Against everyone else</Text>
        <Text style={[st.big, peer.unlocked && !level && { color: ahead ? colors.correctFg : colors.wrongFg }]}>
          {!peer.unlocked ? "—" : level ? "Level" : `${ahead ? "+" : ""}${peer.delta}`}{peer.unlocked && !level ? <Text style={st.unit}> points</Text> : null}
        </Text>
        <Text style={st.tileSub}>
          {peer.unlocked ? `You ${peer.yours}%, others ${peer.expected}% on the same questions`
            : peer.shared_needed > 0 ? `Answer ${peer.shared_needed} more question${peer.shared_needed === 1 ? "" : "s"} others have sat`
              : "Waiting for more learners on your questions"}
        </Text>
      </Card>
    </View>
  );
}

function OverTimeCard() {
  const st = useStyles();
  const q = useQuery({ queryKey: ["over-time"], queryFn: () => api.get<OverTime>("/study-tools/performance-over-time") });
  const d = q.data;
  const last = d?.points[d.points.length - 1];
  return (
    <Card style={st.panel}>
      <View style={st.panelHead}>
        <Text style={st.h2}>Performance over time</Text>
        {d?.unlocked && last ? <Text style={st.now}>{last.running}% overall</Text> : null}
      </View>
      {!d ? (q.error ? <Text style={st.note}>Could not load your score over time</Text> : <Loading />)
        : !d.unlocked ? (
          <Text style={st.note}>{d.answers_needed > 0
            ? `Answer ${d.answers_needed} more question${d.answers_needed === 1 ? "" : "s"} to unlock this chart.`
            : `Complete ${d.sessions_needed} more session${d.sessions_needed === 1 ? "" : "s"} to unlock this chart.`}</Text>
        ) : <LineChart points={d.points} />}
    </Card>
  );
}

function SplitCard() {
  const colors = useColors();
  const st = useStyles();
  const [basis, setBasis] = useState<"all" | "latest">("all");
  const q = useQuery({ queryKey: ["answer-split"], queryFn: () => api.get<AnswerSplit>("/study-tools/answer-split") });
  const d = q.data;
  const split = d?.[basis];
  return (
    <Card style={st.panel} testID="answer-split">
      <Text style={st.h2}>Analysis</Text>
      <Segmented value={basis} onChange={setBasis} options={[["all", "All attempts"], ["latest", "Latest attempt"]]} />
      {!split ? <Loading /> : split.total === 0 ? <Text style={st.note}>Nothing sat yet.</Text> : (
        <>
          <View style={st.donutRow}>
            <Donut correct={split.correct} hinted={split.correct_with_hints} incorrect={split.incorrect} skipped={split.unanswered} />
            <View style={{ gap: 6, flex: 1 }}>
              <Legend colour={colors.correctFg} text={`${split.correct} correct`} />
              {split.correct_with_hints > 0 ? <Legend colour={colors.correctBd} text={`${split.correct_with_hints} correct after a tip`} /> : null}
              <Legend colour={colors.wrongFg} text={`${split.incorrect} incorrect`} />
              <Legend colour={colors.border} text={`${split.unanswered} unanswered`} />
            </View>
          </View>
          <Text style={st.note}>{basis === "all"
            ? `${d!.attempts} session${d!.attempts === 1 ? "" : "s"}, ${d!.unique_questions} unique question${d!.unique_questions === 1 ? "" : "s"}.`
            : `Your most recent answer to each of ${d!.unique_questions} question${d!.unique_questions === 1 ? "" : "s"}.`}</Text>
        </>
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

function CompletionCard() {
  const st = useStyles();
  const [range, setRange] = useState("30");
  const q = useQuery({
    queryKey: ["completion", range],
    queryFn: () => api.get<Completion>(range === "all" ? "/study-tools/completion" : `/study-tools/completion?days=${range}`),
    placeholderData: (previous) => previous,
  });
  const d = q.data;
  return (
    <Card style={st.panel}>
      <Text style={st.h2}>Completion</Text>
      <Segmented value={range} onChange={setRange} options={RANGES} />
      {q.error && !d ? <Text style={st.note}>Could not load your completion</Text> : (
        <View style={st.tiles}>
          <Stat value={d ? `${d.answered}` : "—"} of={d ? `/${d.bank_total}` : undefined} label="Questions answered" />
          <Stat value={d?.percent_correct != null ? `${d.percent_correct}%` : "—"} label="Answered correctly" />
          <Stat value={clock(d?.seconds_per_question)} label="Time per question" />
          <Stat value={hours(d?.seconds_total)} label="Total time spent" />
        </View>
      )}
    </Card>
  );
}

function Stat({ value, of, label }: { value: string; of?: string; label: string }) {
  const st = useStyles();
  return (
    <View style={st.stat}>
      <Text style={st.tileValue}>{value}{of ? <Text style={st.tileOf}>{of}</Text> : null}</Text>
      <Text style={st.tileLabel}>{label}</Text>
    </View>
  );
}

function ByCategory() {
  const st = useStyles();
  const q = useQuery({ queryKey: ["by-category"], queryFn: () => api.get<CategoryScores>("/study-tools/performance-by-category") });
  const [all, setAll] = useState(false);
  const [count, setCount] = useState("10");
  const rows = q.data?.categories || [];
  if (!rows.length) return null;
  const main = rows.filter((r) => !r.parent_id).sort((a, b) => b.answered - a.answered);
  const kids = (id: number) => rows.filter((r) => r.parent_id === id).sort((a, b) => b.answered - a.answered);
  const branch = (id: number, depth: number): React.ReactNode[] =>
    kids(id).flatMap((r) => [<CategoryRow key={r.category_id} row={r} depth={depth} />, ...branch(r.category_id, depth + 1)]);
  return (
    <Card style={st.panel} testID="by-category">
      <View style={st.panelHead}>
        <Text style={st.h2}>Performance by category</Text>
        <Button small label={`Show all (${rows.length})`} onPress={() => setAll(true)} />
      </View>
      <Text style={st.blockLabel}>Adaptive session</Text>
      <Segmented value={count} onChange={setCount} options={[["3", "3"], ["5", "5"], ["10", "10"], ["15", "15"], ["20", "20"]]} />
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button small kind="primary" label="Start adaptive session" onPress={() => build({ adaptive: "1", count })} />
        {main.length ? (
          <Button small label="On my weakest topics"
            onPress={() => build({ adaptive: "1", count, category: main.slice(0, 3).map((r) => r.category_id).join(",") })} />
        ) : null}
      </View>
      {main.map((r) => <CategoryRow key={r.category_id} row={r} depth={0} />)}
      <Sheet open={all} title="All categories" onClose={() => setAll(false)} tall>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
          {main.flatMap((r) => [<CategoryRow key={r.category_id} row={r} depth={0} />, ...branch(r.category_id, 1)])}
        </ScrollView>
      </Sheet>
    </Card>
  );
}

function CategoryRow({ row, depth }: { row: CategoryScores["categories"][number]; depth: number }) {
  const st = useStyles();
  return (
    <View style={[st.catRow, { marginLeft: depth * 14 }]}>
      <Text style={st.catName} numberOfLines={2}>{row.name}</Text>
      <View style={st.catTrack}><View style={[st.catFill, { width: `${row.accuracy}%` }]} /></View>
      <Text style={st.catPct}>{row.accuracy}%</Text>
      <Text style={st.catCount}>{row.correct}/{row.answered}</Text>
    </View>
  );
}

/** Your sessions, each opening its own analysis; the latest first. */
function Sessions({ latest }: { latest: number | null }) {
  const colors = useColors();
  const st = useStyles();
  const q = useQuery({ queryKey: ["sessions"], queryFn: () => api.get<SessionRow[]>("/quizzes/sessions") });
  const rows = (q.data || []).filter((r) => r.last_attempt_id);
  if (!q.data) return q.error ? <ErrorBox message="Could not load your sessions" onRetry={() => q.refetch()} /> : <Loading />;
  if (!rows.length) return <Text style={st.note}>No finished sessions yet.</Text>;
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <Card key={r.quiz_id} onPress={() => router.push({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(r.last_attempt_id) } })}
          style={[st.sessionCard, r.last_attempt_id === latest && st.focusOn]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={st.focusName} numberOfLines={2}>{r.title}</Text>
            <Text style={st.note}>{r.mode === "learning" ? "Study mode" : "Exam mode"}{r.last_percentage != null ? ` · ${Math.round(r.last_percentage)}%` : ""}</Text>
          </View>
          <Icon name="right" color={colors.subtle} />
        </Card>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.3 },
  h2: { color: colors.text, fontSize: 18, fontWeight: "800" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  panel: { gap: 10 },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "45%", gap: 3, paddingVertical: 14 },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  tileOf: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  tileLabel: { color: colors.muted, fontSize: 13 },
  tileSub: { color: colors.subtle, fontSize: 12.5 },
  big: { color: colors.text, fontSize: 30, fontWeight: "800", fontVariant: ["tabular-nums"] },
  unit: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  now: { color: colors.primary, fontWeight: "800" },
  locked: { backgroundColor: colors.warnSoft, borderColor: colors.warnSoftBd, gap: 4 },
  lockedTitle: { color: colors.warnFg, fontWeight: "800", fontSize: 15 },
  focus: { gap: 4 },
  focusOn: { borderColor: colors.primary, borderWidth: 1.5 },
  focusHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  focusName: { color: colors.text, fontSize: 16, fontWeight: "700" },
  focusMetrics: { flexDirection: "row", alignItems: "center", gap: 18 },
  metricValue: { color: colors.text, fontSize: 17, fontWeight: "800", fontVariant: ["tabular-nums"] },
  metricLabel: { color: colors.muted, fontSize: 12 },
  status: { marginLeft: "auto", fontSize: 12.5, fontWeight: "700", color: colors.muted, backgroundColor: colors.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  statusFocus: { color: colors.focusFg, backgroundColor: colors.focusBg },
  statusOk: { color: colors.correctFg, backgroundColor: colors.correctBg },
  blockLabel: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  blockValue: { color: colors.text, fontSize: 15, fontWeight: "700" },
  bar: { flexDirection: "row", height: 8, borderRadius: 4, backgroundColor: colors.strong, overflow: "hidden" },
  seg: { height: 8 },
  donutRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  stat: { flexGrow: 1, flexBasis: "45%", gap: 2, paddingVertical: 6 },
  catRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  catName: { flex: 1.4, color: colors.text, fontSize: 14 },
  catTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  catFill: { height: 6, backgroundColor: colors.primary },
  catPct: { width: 50, textAlign: "right", color: colors.text, fontWeight: "700", fontSize: 13.5, fontVariant: ["tabular-nums"] },
  catCount: { width: 56, textAlign: "right", color: colors.muted, fontSize: 12.5, fontVariant: ["tabular-nums"] },
  sessionCard: { flexDirection: "row", alignItems: "center", gap: 10 },
}));
