// "Ready for you": the session the website prepares for this learner now
// (frontend/src/components/PreparedSession.jsx), its topics and why each,
// the length to change, and Start session.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

import { Stepper } from "@/components/Stepper";
import { Bone } from "@/components/Skeleton";
import { Button, Card, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
// The panel's summary is a description, not prose: cross-references read as their words.
import { plainWikiText } from "@/lib/crossRefs";
import { sessionTitle } from "@/lib/sessions";
import { gutter, makeStyles } from "@/lib/theme";
import type { PreparedPlan } from "@/lib/types";

/** "Ready for you": the session this learner should sit now, and why, before they start it. */
export function ReadyForYou() {
  const st = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  // What was asked for, or null while the plan decides the length.
  const [chosen, setChosen] = useState<number | null>(null);
  const [asked, setAsked] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setAsked(chosen), chosen === null ? 0 : 300);
    return () => clearTimeout(t);
  }, [chosen]);
  const plan = useQuery({
    queryKey: ["prepared", asked],
    queryFn: () => api.get<PreparedPlan>(asked ? `/questions/builder/prepared?count=${asked}` : "/questions/builder/prepared"),
    placeholderData: (previous) => previous,
  });
  const [starting, setStarting] = useState(false);
  const p = plan.data;
  // Nothing saved yet and the server not answered: the panel's place, so
  // Home does not jump when it comes. Once answered, none means no panel.
  if (!p) return plan.isPending && !plan.error ? <ReadySkeleton /> : null;
  if (!p.count) return null;

  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const made = await api.post<{ id: number }>("/questions/builder/prepared", { count: chosen ?? p.count, mode: "learning", title: sessionTitle("Prepared session") });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      router.push({ pathname: "/session/[quizId]", params: { quizId: String(made.id) } });
    } catch (e: any) {
      toast(e.message || "Could not start that session. Try again.", { error: true });
    }
    setStarting(false);
  };

  return (
    <Card style={st.panel} testID="ready-for-you">
      <Text style={[st.basis, p.basis === "cold_start" && st.basisCold]}>{p.basis === "cold_start" ? "Starting point" : "Personalized"}</Text>
      <Text style={st.body}>{plainWikiText(p.summary)}</Text>
      <View style={{ gap: 12, marginTop: 4 }}>
        {p.topics.map((t) => (
          <View key={t.category_id ?? t.name} style={{ gap: 4 }}>
            <View style={st.topicLine}>
              <Text style={st.topicName} numberOfLines={2}>{t.name}</Text>
              <Text style={st.topicCount}>{t.count} question{t.count === 1 ? "" : "s"}</Text>
            </View>
            <View style={st.track}><View style={[st.fill, { width: `${Math.round((100 * t.count) / p.count)}%` }]} /></View>
            <Text style={st.reason}>{t.reason}</Text>
          </View>
        ))}
      </View>
      <View style={st.countRow}>
        <Stepper value={chosen ?? p.count} min={1} max={200} step={5} label="Number of questions" onChange={setChosen} />
        <Text style={[st.reason, { flex: 1 }]}>{p.length_reason}</Text>
      </View>
      <Button kind="primary" icon="play" label="Start session" busy={starting} onPress={start} testID="start-prepared" />
      <Pressable onPress={() => { tap(); router.push("/new-session"); }} accessibilityRole="link" hitSlop={8}>
        <Text style={st.link}>Build a test yourself</Text>
      </Pressable>
    </Card>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  panel: { marginHorizontal: gutter, gap: 10 },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  reason: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  basis: { alignSelf: "flex-start", color: colors.primary, backgroundColor: colors.primarySoft, fontSize: 12.5, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  basisCold: { color: colors.muted, backgroundColor: colors.bg },
  topicLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10 },
  topicName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  topicCount: { color: colors.muted, fontSize: 13.5, fontWeight: "600" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  countRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
  link: { color: colors.primary, fontWeight: "700", fontSize: 14.5 },
}));

/** The panel's outline while the plan is on its way. */
function ReadySkeleton() {
  const st = useStyles();
  return (
    <Card style={[st.panel, { gap: 10 }]} testID="ready-for-you-skeleton">
      <Bone style={{ height: 12, width: 90 }} />
      <Bone style={{ height: 14, width: "92%" }} />
      <Bone style={{ height: 14, width: "70%" }} />
      <Bone style={{ height: 40, width: "100%", borderRadius: 12, marginTop: 4 }} />
    </Card>
  );
}
