// A plan block's reading. ReadingRow: one article, ticked when read, opened
// inside the plan. PlanReadingFoot and usePlanReading: the article screen
// framed by its block, as the website's CourseReadPage — read on arrival,
// "Article 2 of 6", Previous article, and "Mark as read and continue" (or
// "…and finish" on the block's last article, back to the block).
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/lib/api";
import { markReading } from "@/lib/plans";
import { makeStyles, useColors } from "@/lib/theme";
import type { PlanReading, StudyPlan } from "@/lib/types";
import { Icon } from "./Icon";
import { Button, tap } from "./ui";

export const usePlan = (planId: number | string | undefined) =>
  useQuery({ queryKey: ["plan", Number(planId)], queryFn: () => api.get<StudyPlan>(`/study-plans/${planId}`), enabled: !!planId });

const openReading = (planId: number, link: PlanReading, replace = false) => {
  const to = { pathname: "/article/[ref]" as const, params: { ref: String(link.article_id), plan: String(planId), link: String(link.link_id) } };
  if (replace) router.replace(to); else router.push(to);
};

export function ReadingRow({ planId, link, onToggle }: { planId: number; link: PlanReading; onToggle: () => void }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <View style={st.row}>
      <Pressable onPress={() => { tap(); onToggle(); }} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: link.read }}
        accessibilityLabel={`Mark ${link.title} as read`} style={st.tick}>
        <Icon name={link.read ? "tickFill" : "tick"} size={24} color={link.read ? colors.ok : colors.subtle} />
      </Pressable>
      <Pressable onPress={() => { tap(); openReading(planId, link); }}
        style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.7 }]} accessibilityRole="link">
        <Text style={[st.title, link.read && st.read]}>{link.title}</Text>
      </Pressable>
      {link.status !== "published" ? <Text style={st.draft}>draft</Text> : null}
    </View>
  );
}

export type InPlan = { planId: number; planName: string; blockTitle: string; at: number; count: number; link: PlanReading; prev: PlanReading | null; next: PlanReading | null };

/** The article's place in its plan block, when it was opened from one; read on arrival. */
export function usePlanReading(planParam?: string, linkParam?: string): InPlan | null {
  const qc = useQueryClient();
  const plan = usePlan(planParam);
  const linkId = Number(linkParam);
  const block = plan.data?.blocks.find((b) => b.articles.some((a) => a.link_id === linkId));
  const reading = block?.articles || [];
  const at = reading.findIndex((a) => a.link_id === linkId);
  const link = at >= 0 ? reading[at] : null;
  const marked = useRef(false);
  useEffect(() => {
    if (!plan.data || !link || link.read || marked.current) return;
    marked.current = true;
    markReading(qc, plan.data.id, link, true).catch(() => {});
  }, [qc, plan.data, link]);
  if (!plan.data || !block || !link) return null;
  return { planId: plan.data.id, planName: plan.data.name, blockTitle: block.title, at, count: reading.length, link,
    prev: at > 0 ? reading[at - 1] : null, next: at < reading.length - 1 ? reading[at + 1] : null };
}

export function PlanCrumbs({ p }: { p: InPlan }) {
  const st = useStyles();
  return <Text style={st.crumbs}>{p.planName} › {p.blockTitle} · Article {p.at + 1} of {p.count}</Text>;
}

export function PlanReadingFoot({ p }: { p: InPlan }) {
  const qc = useQueryClient();
  const st = useStyles();
  const insets = useSafeAreaInsets();
  const onward = async () => {
    if (!p.link.read) await markReading(qc, p.planId, p.link, true).catch(() => {});
    if (p.next) openReading(p.planId, p.next, true); else router.back();
  };
  return (
    <View style={[st.bar, { paddingBottom: 10 + insets.bottom }]}>
      {p.prev ? <Button small label="Previous" icon="left" onPress={() => openReading(p.planId, p.prev!, true)} /> : null}
      <Button kind="primary" small icon={p.next ? "right" : "check"} label={p.next ? "Mark as read and continue" : "Mark as read and finish"}
        onPress={onward} style={{ flex: 1 }} testID="reading-onward" />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  tick: { width: 32, alignItems: "center" },
  title: { color: colors.primary, fontSize: 15.5, fontWeight: "600" },
  read: { color: colors.muted },
  draft: { color: colors.muted, fontSize: 12, fontWeight: "700", backgroundColor: colors.bg, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  crumbs: { color: colors.muted, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  bar: { flexDirection: "row", gap: 10, paddingHorizontal: 12, paddingTop: 10, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
}));
