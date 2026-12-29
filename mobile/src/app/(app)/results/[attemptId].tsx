// Review session: a finished session's questions again in the player, one at
// a time, as the website's review wears the player (frontend/src/pages/
// ResultsPage.jsx): your answer and the right one marked, what everybody else
// picked, why each option is right or wrong, the explanation and its key
// points; Previous and Next, the question map coloured by how each went, and
// Give feedback. The score and what to do next are the session's own page,
// where the last question's Done goes back to.
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { AuthImage } from "@/components/Figure";
import { Icon } from "@/components/Icon";
import { CopyText } from "@/components/CopyText";
import { Markdown } from "@/components/Markdown";
import { ReadingText } from "@/components/ReadingText";
import { QuestionFeedback } from "@/components/SessionTools";
import { Sheet } from "@/components/Sheet";
import { Button, ErrorBox, Loading, tap } from "@/components/ui";
import { api } from "@/lib/api";
import { explanationWords, offersCopy } from "@/lib/reading";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { AttemptAnswer, AttemptDetail } from "@/lib/types";

type Responses = { sample_size: number; options: { option: string; percentage: number }[] };
type How = "right" | "wrong" | "skip";
const how = (a: AttemptAnswer): How => (a.user_answer == null || a.user_answer === "" || a.withdrawn ? "skip" : a.is_correct ? "right" : "wrong");
// The player's own setting: what everybody else picked, shown or hidden.
const STATS_KEY = "ph:show-stats";

export default function Review() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const { attemptId, q: from } = useLocalSearchParams<{ attemptId: string; q?: string }>();
  const query = useQuery({ queryKey: ["attempt", attemptId], queryFn: () => api.get<AttemptDetail>(`/attempts/${attemptId}`) });
  const [idx, setIdx] = useState(() => Math.max(0, (Number(from) || 1) - 1));
  const [mapOpen, setMapOpen] = useState(false);
  const [feedback, setFeedback] = useState(false);
  // The attending tip, open on the question it was opened for.
  const [tipFor, setTipFor] = useState<number | null>(null);
  const scroll = useRef<ScrollView>(null);
  const answers = query.data?.answers || [];
  const at = Math.min(idx, Math.max(0, answers.length - 1));
  const a = answers[at];
  const qid = a?.question_id;
  const tipOpen = tipFor != null && tipFor === qid;
  // Each question opens at its top.
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [qid]);

  const responses = useQuery({
    queryKey: ["responses", Number(attemptId), qid],
    queryFn: () => api.get<Responses>(`/study-tools/attempts/${attemptId}/questions/${qid}/responses`),
    enabled: !!qid, staleTime: 60_000, retry: false,
  });
  const statsPref = useQuery({ queryKey: ["pref", STATS_KEY], queryFn: async () => (await AsyncStorage.getItem(STATS_KEY)) !== "0", staleTime: Infinity });
  const showStats = statsPref.data ?? true;
  const toggleStats = () => {
    tap();
    qc.setQueryData(["pref", STATS_KEY], !showStats);
    AsyncStorage.setItem(STATS_KEY, showStats ? "0" : "1").catch(() => {});
  };
  const stats = showStats && responses.data?.sample_size ? responses.data.options : null;

  // Back to where the review was opened from: the session's page.
  const close = () => (router.canGoBack() ? router.back()
    : router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } }));
  const go = (i: number) => { tap(); setIdx(i); };
  const d = query.data;

  if (!d || !a) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
        <Header title="Review" onClose={close} />
        {query.error ? <ErrorBox message={(query.error as Error).message || "Not found"} onRetry={() => query.refetch()} />
          : d ? <ErrorBox message="This session has no questions." /> : <Loading />}
      </SafeAreaView>
    );
  }
  const state = how(a);
  const last = at === answers.length - 1;

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title="Review" sub={`${at + 1} of ${answers.length} · ${d.mode === "study" ? "Learning" : "Exam"}`} onClose={close}
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Pressable onPress={() => { tap(); setMapOpen(true); }} style={st.iconBtn} accessibilityLabel="Question map"><Icon name="grid" size={22} /></Pressable>
            <Pressable onPress={() => { tap(); setFeedback(true); }} style={st.iconBtn} accessibilityLabel="Give feedback"><Icon name="flag" size={22} /></Pressable>
          </View>
        } />
      <View style={st.progress}><View style={[st.progressFill, { width: `${(100 * (at + 1)) / answers.length}%` }]} /></View>

      <ScrollView ref={scroll} contentContainerStyle={{ ...page, padding: gutter, paddingBottom: 30 }}>
        <View style={[st.verdict, state === "right" ? st.verdictRight : state === "wrong" ? st.verdictWrong : null]} testID="review-verdict">
          <Icon name={state === "right" ? "tickFill" : state === "wrong" ? "x" : "info"} size={16}
            color={state === "right" ? colors.ok : state === "wrong" ? colors.danger : colors.muted} />
          <Text style={[st.verdictText, state === "right" ? { color: colors.correctFg } : state === "wrong" ? { color: colors.wrongFg } : null]}>
            {state === "right" ? "Correct" : state === "wrong" ? "Incorrect" : "Not answered"}
          </Text>
        </View>
        {a.category_breadcrumbs?.length ? <Text style={st.crumbs} numberOfLines={1}>{a.category_breadcrumbs.map((b) => b.name).join(" › ")}</Text> : null}
        <Markdown attemptId={d.id}>{a.question_text}</Markdown>
        {a.image_path ? <AuthImage path={a.image_path} attemptId={d.id} aspect={a.image_width && a.image_height ? a.image_width / a.image_height : undefined} /> : null}

        {a.attending_tip ? (
          <View style={{ marginBottom: 10 }}>
            <Pressable onPress={() => { tap(); setTipFor(tipOpen ? null : a.question_id); }} style={[st.tipBtn, tipOpen && st.tipBtnOn]} accessibilityRole="button"
              accessibilityState={{ selected: tipOpen }} accessibilityLabel="Attending tip">
              <Text style={[st.tipBtnText, tipOpen && { color: colors.primary }]}>⚕ Attending tip</Text>
            </Pressable>
            {tipOpen ? (
              <View style={st.tip}>
                <Text style={st.tipMark}>⚕</Text>
                <View style={{ flex: 1 }}><Markdown size={15.5} attemptId={d.id}>{a.attending_tip}</Markdown></View>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: 10, marginTop: 6 }}>
          {(a.options || []).map((opt, i) => {
            const right = opt === a.correct_answer;
            const wrong = !right && opt === a.user_answer;
            const letter = String.fromCharCode(65 + i);
            return (
              <View key={`${i}-${opt}`} style={[st.option, right && st.optionRight, wrong && st.optionWrong]} testID={`review-option-${letter}`}>
                <View style={[st.letter, right && { backgroundColor: colors.ok, borderColor: colors.ok }, wrong && { backgroundColor: colors.danger, borderColor: colors.danger }]}>
                  <Text style={[st.letterText, (right || wrong) && { color: colors.onFill }]}>{letter}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.optionText, right && { color: colors.correctFg }, wrong && { color: colors.wrongFg }]}>{opt}</Text>
                  {opt === a.user_answer ? <Text style={st.optionTag}>Your answer</Text> : null}
                  {stats?.[i] ? (
                    <View style={st.statRow} accessibilityLabel={`${stats[i].percentage}% chose this`}>
                      <View style={st.statTrack}><View style={[st.statFill, { width: `${stats[i].percentage}%` }]} /></View>
                      <Text style={st.statPct}>{stats[i].percentage}%</Text>
                    </View>
                  ) : null}
                  {a.option_explanations?.[opt] ? <ReadingText selectable style={st.optionWhy}>{a.option_explanations[opt]}</ReadingText> : null}
                </View>
              </View>
            );
          })}
        </View>

        {responses.data?.sample_size ? (
          <Pressable onPress={toggleStats} style={st.statsToggle} accessibilityRole="button" accessibilityState={{ selected: showStats }}>
            <Text style={st.statsToggleText}>{showStats ? "Hide stats" : "Show stats"}</Text>
          </Pressable>
        ) : null}
        {a.explanation || a.explanation_image_path ? (
          <View style={st.expl}>
            {/* The title, and for a long explanation a quiet Copy of its words (components/CopyText). */}
            <View style={st.explHead}>
              <Text style={st.explTitle}>{state === "skip" ? "Answer" : state === "right" ? "Correct" : `The answer is ${a.correct_answer}`}</Text>
              {offersCopy(a.explanation) ? (
                <CopyText words={() => explanationWords(a.explanation, a.key_points)} label="Copy explanation" style={st.explCopy} testID="copy-explanation" />
              ) : null}
            </View>
            {a.explanation ? <Markdown size={15.5} attemptId={d.id}>{a.explanation}</Markdown> : null}
            {a.explanation_image_path ? <AuthImage path={a.explanation_image_path} attemptId={d.id}
              aspect={a.explanation_image_width && a.explanation_image_height ? a.explanation_image_width / a.explanation_image_height : undefined} /> : null}
            {a.key_points?.length ? (
              <View style={{ marginTop: 6 }}>
                <Text style={st.keyTitle}>Key points</Text>
                {a.key_points.map((k, i) => <ReadingText key={i} selectable style={st.key}>• {k.text}</ReadingText>)}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View style={st.foot}>
        <View style={st.footIn}>
          <Pressable onPress={() => at > 0 && go(at - 1)} disabled={at === 0} style={[st.prev, at === 0 && { opacity: 0.4 }]} accessibilityLabel="Previous question">
            <Icon name="left" />
          </Pressable>
          <Button kind="primary" label={last ? "Done" : "Next"} small onPress={() => (last ? close() : go(at + 1))} style={{ flex: 1 }} testID="review-next" />
        </View>
      </View>

      <Modal visible={mapOpen} transparent animationType="fade" onRequestClose={() => setMapOpen(false)}>
        <Pressable style={st.backdrop} onPress={() => setMapOpen(false)}>
          <Pressable style={st.map} onPress={() => {}}>
            <Text style={st.mapTitle}>Questions</Text>
            <View style={st.mapGrid}>
              {answers.map((x, i) => {
                const h = how(x);
                return (
                  <Pressable key={x.question_id} onPress={() => { setMapOpen(false); go(i); }} accessibilityLabel={`Question ${i + 1}`}
                    style={[st.cell, h === "right" && st.cellRight, h === "wrong" && st.cellWrong, i === at && st.cellNow]}>
                    <Text style={[st.cellText, h !== "skip" && { color: colors.onFill }]}>{i + 1}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Sheet open={feedback} title="Give feedback" onClose={() => setFeedback(false)} tall>
        <QuestionFeedback questionId={a.question_id} />
      </Sheet>
    </SafeAreaView>
  );
}

function Header({ title, sub, onClose, right }: { title: string; sub?: string; onClose: () => void; right?: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.head}>
      <Pressable onPress={onClose} style={st.iconBtn} accessibilityLabel="Close"><Icon name="x" /></Pressable>
      <View style={{ flex: 1 }}>
        <Text style={st.headTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={st.headSub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

// The player's styles, so a reviewed question looks as it did when answered.
const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  headTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  headSub: { color: colors.muted, fontSize: 13 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  progress: { height: 3, backgroundColor: colors.strong },
  progressFill: { height: 3, backgroundColor: colors.primary },
  verdict: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 10, height: 28, marginBottom: 10, backgroundColor: colors.card },
  verdictRight: { borderColor: colors.correctBd, backgroundColor: colors.correctBg },
  verdictWrong: { borderColor: colors.wrongBd, backgroundColor: colors.wrongBg },
  verdictText: { color: colors.muted, fontWeight: "800", fontSize: 13 },
  crumbs: { color: colors.muted, fontSize: 13, marginBottom: 8, fontWeight: "600" },
  option: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card },
  optionRight: { borderColor: colors.correctBd, backgroundColor: colors.correctBg },
  optionWrong: { borderColor: colors.wrongBd, backgroundColor: colors.wrongBg },
  letter: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: -1 },
  letterText: { color: colors.muted, fontWeight: "800", fontSize: 13.5 },
  optionText: { color: colors.text, fontSize: 16, lineHeight: 22 },
  optionTag: { color: colors.muted, fontSize: 12.5, fontWeight: "700", marginTop: 3 },
  optionWhy: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  statRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  statTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  statFill: { height: 6, borderRadius: 3, backgroundColor: colors.subtle },
  statPct: { color: colors.muted, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"], minWidth: 44, textAlign: "right" },
  statsToggle: { alignSelf: "flex-end", marginTop: 12, paddingHorizontal: 10, height: 32, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  statsToggleText: { color: colors.text, fontWeight: "700", fontSize: 13.5 },
  tipBtn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", height: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  tipBtnOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  tipBtnText: { color: colors.text, fontWeight: "700", fontSize: 14 },
  tip: { flexDirection: "row", gap: 10, marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1, backgroundColor: colors.explBg, borderColor: colors.explBd },
  tipMark: { fontSize: 18, color: colors.muted },
  expl: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: colors.explBg, borderLeftWidth: 4, borderLeftColor: colors.explBd },
  explHead: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 8 },
  explTitle: { flex: 1, color: colors.text, fontSize: 16.5, fontWeight: "800" },
  // Level with the title's first line, its edge on the box's padding.
  explCopy: { marginTop: -8, marginRight: -8 },
  keyTitle: { color: colors.text, fontWeight: "800", marginBottom: 4 },
  key: { color: colors.text, fontSize: 15, lineHeight: 21, marginBottom: 3 },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, flexDirection: "row", gap: 10, padding: 12 },
  prev: { width: 44, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  map: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 34 },
  mapTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 12 },
  mapGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { width: 44, height: 44, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  cellRight: { backgroundColor: colors.ok, borderColor: colors.ok },
  cellWrong: { backgroundColor: colors.danger, borderColor: colors.danger },
  cellNow: { borderColor: colors.text, borderWidth: 2.5 },
  cellText: { color: colors.text, fontWeight: "700" },
}));
