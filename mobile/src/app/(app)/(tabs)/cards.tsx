// Cards: the website's Decks page (frontend/src/pages/FlashcardsPage.jsx) for
// a phone. Today across every deck, Before the exam once there is an exam
// date, and the decks as the website lists them: main decks with their
// sub-decks beneath (closed until opened), each counting what is inside it.
// A deck opens its sheet: study it, every card, rate it, its settings
// preset, whether it is in Today, its statistics, custom study and cards,
// starting it afresh, or taking it off the list (each undoable).
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { Button, Card, Chip, Empty, ErrorBox, SectionTitle, tap, useToast } from "@/components/ui";
import { Waiting } from "@/components/Skeleton";
import { api } from "@/lib/api";
import * as DS from "@/lib/deckStudy";
import { deckForest, rollUp, visibleNodes, type DeckNode } from "@/lib/decks";
import { examLabel } from "@/lib/examDate";
import { summary } from "@/lib/presets";
import { todayCounts } from "@/lib/study";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { Deck } from "@/lib/types";
import { usePullRefresh } from "@/lib/pullRefresh";

// The main decks opened on this phone.
const OPEN_KEY = "ph:decks-open";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Cards() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const tz = new Date().getTimezoneOffset();
  const today = useQuery({ queryKey: ["queue-summary"], queryFn: () => todayCounts(tz) });
  const decks = useQuery({ queryKey: ["decks-mine"], queryFn: () => api.get<{ decks: Deck[] }>("/flashcards/shared") });
  const exam = useQuery({ queryKey: ["exam-plan"], queryFn: DS.examPlan });
  const presets = useQuery({ queryKey: ["presets"], queryFn: DS.presets });
  const pull = usePullRefresh(() => Promise.all([today.refetch(), decks.refetch(), exam.refetch(), presets.refetch()]));
  const list = useMemo(() => decks.data?.decks || [], [decks.data]);

  const [open, setOpen] = useState<Set<number>>(new Set());
  useEffect(() => {
    AsyncStorage.getItem(OPEN_KEY).then((v) => { if (v) setOpen(new Set(JSON.parse(v))); }).catch(() => {});
  }, []);
  const toggle = (id: number) => {
    tap();
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      AsyncStorage.setItem(OPEN_KEY, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  };
  const roots = useMemo(() => deckForest(list), [list]);
  const rows = visibleNodes(roots, open);
  const [chosenId, setChosenId] = useState<number | null>(null);
  const chosen = chosenId != null ? rows.find((n) => n.deck.id === chosenId) || null : null;
  // A removal to take back.
  const [removed, setRemoved] = useState<Deck | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["decks-mine"] });
    qc.invalidateQueries({ queryKey: ["decks-available"] });
    qc.invalidateQueries({ queryKey: ["queue-summary"] });
  };
  // The list as the server now has it for one deck, without a refetch.
  const patchDeck = (id: number, changes: Partial<Deck>) =>
    qc.setQueryData<{ decks: Deck[] }>(["decks-mine"], (old) => (old ? { ...old, decks: old.decks.map((d) => (d.id === id ? { ...d, ...changes } : d)) } : old));

  const remove = async (d: Deck) => {
    try {
      await DS.removeDeck(d.id);
      setChosenId(null);
      setRemoved(d);
      refresh();
    } catch (e: any) { toast(e.message, { error: true }); }
  };
  const addBack = async () => {
    const d = removed;
    setRemoved(null);
    if (!d) return;
    try { await DS.addDeck(d.id); refresh(); } catch (e: any) { toast(e.message, { error: true }); }
  };

  const c = today.data?.counts;
  const waiting = c ? c.learning + c.review + c.new : 0;
  const plan = exam.data;
  const upcoming = !!plan?.exam_date && !plan.passed;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: removed ? 90 : 40 }}
        refreshControl={<RefreshControl refreshing={pull.refreshing}
          onRefresh={pull.onRefresh} tintColor={colors.primary} progressBackgroundColor={colors.card} />}>
        <Text style={st.h1}>Flashcards</Text>
        <View style={st.tools}>
          <Chip icon="chart" label="Statistics" onPress={() => router.push("/card-stats")} />
          <Chip icon="search" label="Custom study" onPress={() => router.push("/custom-study")} />
          <Chip icon="cards" label="Your cards" onPress={() => router.push("/my-cards")} />
          <Chip icon="sliders" label="Study settings" onPress={() => router.push("/study-settings")} />
        </View>

        {c ? (
          <View style={{ paddingHorizontal: gutter }}>
            <Card>
              <Text style={st.todayTitle}>{waiting ? "Study today" : "Nothing due today"}</Text>
              <Text style={st.todayCounts}>
                <Text style={{ color: colors.primary }}>{c.new || 0} new</Text>{" · "}
                <Text style={{ color: colors.danger }}>{c.learning || 0} learning</Text>{" · "}
                <Text style={{ color: colors.ok }}>{c.review || 0} to review</Text>
                {c.done_today > 0 ? ` · ${c.done_today} done today` : ""}
                {(c.leeches || 0) > 0 ? <Text style={{ color: colors.warnFg }}>{` · ${c.leeches} suspended as leeches`}</Text> : null}
              </Text>
              {upcoming ? <Text style={st.exam}>{examLabel(plan!.exam_date)}</Text> : null}
              {plan?.exam_date && plan.passed ? <Text style={[st.exam, { color: colors.warnFg }]}>Exam date passed</Text> : null}
              {waiting > 0 ? <Button kind="primary" icon="play" label="Start" onPress={() => router.push("/review")} style={{ marginTop: 12 }} /> : null}
            </Card>
          </View>
        ) : null}

        {upcoming && list.length > 0 ? <ExamReview decks={list} /> : null}

        <SectionTitle title="Your decks" right={<Button small kind="outline" icon="plus" label="Add decks" onPress={() => router.push("/add-decks")} />} />
        {!decks.data && !decks.error ? <Waiting query={decks} /> : decks.error && !decks.data ? (
          <ErrorBox message={(decks.error as Error).message} onRetry={() => decks.refetch()} />
        ) : !rows.length ? (
          <View style={{ paddingHorizontal: gutter }}>
            <Empty icon="cards" title="No decks yet" />
            <Button kind="primary" label="Choose decks" onPress={() => router.push("/add-decks")} />
          </View>
        ) : (
          <View style={st.list}>
            {rows.map((node) => (
              <DeckRow key={node.deck.id} node={node} open={open.has(node.deck.id)} onToggle={() => toggle(node.deck.id)}
                onOpen={() => { tap(); setChosenId(node.deck.id); }} />
            ))}
          </View>
        )}
      </ScrollView>

      {removed ? (
        <View style={st.undoBar} accessibilityRole="alert">
          <Text style={st.undoText} numberOfLines={2}>Removed “{removed.title}”</Text>
          <Pressable onPress={addBack} style={st.undoBtn} accessibilityRole="button" accessibilityLabel="Undo"><Text style={st.undoBtnText}>Undo</Text></Pressable>
          <Pressable onPress={() => setRemoved(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss"><Icon name="x" size={18} color={colors.onNavyMuted} /></Pressable>
        </View>
      ) : null}

      <Sheet open={chosen != null} title={chosen?.deck.title || "Deck"} tall onClose={() => setChosenId(null)}>
        {chosen ? (
          <DeckSheet key={chosen.deck.id} node={chosen} presets={presets.data?.presets || []}
            onPatch={(changes) => { patchDeck(chosen.deck.id, changes); qc.invalidateQueries({ queryKey: ["queue-summary"] }); }}
            onChanged={refresh} onRemove={chosen.deck.added ? () => remove(chosen.deck) : null}
            onGo={(path, params) => { setChosenId(null); router.push({ pathname: path as any, params }); }} />
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

function DeckRow({ node, open, onToggle, onOpen }: { node: DeckNode<Deck>; open: boolean; onToggle: () => void; onOpen: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const d = node.deck;
  const kids = node.children.length;
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [st.deck, node.depth > 0 && st.sub, { marginLeft: node.depth * 18 }, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityLabel={d.title}>
      {kids ? (
        <Pressable onPress={onToggle} hitSlop={8} style={st.chev} accessibilityRole="button"
          accessibilityLabel={`${open ? "Close" : "Open"} ${d.title}`} accessibilityState={{ expanded: open }}>
          <Icon name={open ? "down" : "right"} size={20} color={colors.muted} />
        </Pressable>
      ) : <View style={st.chevSpace} />}
      <View style={{ flex: 1 }}>
        <Text style={st.title}>
          {d.title}
          {d.in_today === false ? <Text style={st.tag}>{"  "}not in Today</Text> : null}
        </Text>
        {d.parent_title ? <Text style={st.in}>In {d.parent_title}</Text> : null}
        <Text style={st.meta}>
          {plural(kids ? rollUp(node, "card_count") : d.card_count || 0, "card")}
          {kids ? ` · ${plural(kids, "sub-deck")}` : ""}
          {" · "}<Text style={{ color: colors.ok, fontWeight: "700" }}>{kids ? rollUp(node, "due") : d.due || 0} due</Text>
          {" · "}<Text style={{ color: colors.primary, fontWeight: "700" }}>{kids ? rollUp(node, "unseen") : d.unseen || 0} new</Text>
          {(d.avg_rating || 0) > 0 ? ` · ★ ${d.avg_rating}${d.rating_count ? ` (${d.rating_count})` : ""}` : ""}
        </Text>
      </View>
      <Icon name="more" size={20} color={colors.subtle} />
    </Pressable>
  );
}

/** Before the exam: the cards met so far, weakest first, from the decks ticked
 * (all of them to begin with). A deck brings its sub-decks, so only the top of each tree is offered. */
function ExamReview({ decks }: { decks: Deck[] }) {
  const colors = useColors();
  const st = useStyles();
  const roots = useMemo(() => {
    const ids = new Set(decks.map((d) => d.id));
    return decks.filter((d) => !d.parent_id || !ids.has(d.parent_id));
  }, [decks]);
  const [off, setOff] = useState<Set<number>>(new Set());
  const chosen = roots.filter((d) => !off.has(d.id));
  const flip = (id: number) => { tap(); setOff((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const go = () => router.push({ pathname: "/review", params: { exam: "1", ...(chosen.length < roots.length ? { decks: chosen.map((d) => d.id).join(",") } : {}) } });
  return (
    <View style={{ paddingHorizontal: gutter, marginTop: 12 }}>
      <Card>
        <Text style={st.todayTitle}>Before the exam</Text>
        {roots.length > 1 ? (
          <View style={{ marginTop: 6 }}>
            {roots.map((d) => (
              <Pressable key={d.id} onPress={() => flip(d.id)} style={st.check} accessibilityRole="checkbox" accessibilityState={{ checked: !off.has(d.id) }} accessibilityLabel={d.title}>
                <View style={[st.box, !off.has(d.id) && st.boxOn]}>{!off.has(d.id) ? <Icon name="check" size={14} color={colors.onFill} strokeWidth={3} /> : null}</View>
                <Text style={st.checkText}>{d.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Button kind="outline" label="Weakest cards first" disabled={!chosen.length} onPress={go} style={{ marginTop: 10 }} />
      </Card>
    </View>
  );
}

/** One deck's sheet: studying it, and the website's deck options. */
function DeckSheet({ node, presets, onPatch, onChanged, onRemove, onGo }: {
  node: DeckNode<Deck>; presets: { id: number; name: string; config: any }[];
  onPatch: (changes: Partial<Deck>) => void; onChanged: () => void; onRemove: (() => void) | null;
  onGo: (path: string, params: Record<string, string>) => void;
}) {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const d = node.deck;
  const kids = node.children.length;
  const dueN = kids ? rollUp(node, "due") : d.due || 0;
  const newN = kids ? rollUp(node, "unseen") : d.unseen || 0;
  const [picking, setPicking] = useState(false);
  // Starting the deck afresh: asked about here, and one Undo away afterwards.
  const [reset, setReset] = useState<{ stage: "confirm"; started: number } | { stage: "done"; op: DS.BulkOp } | null>(null);
  const [busy, setBusy] = useState(false);
  const chosenPreset = presets.find((p) => p.id === d.preset_id);

  const put = async (changes: Partial<DS.DeckSettings>) => {
    try {
      const out = await DS.setDeckSettings(d.id, changes);
      onPatch({ preset_id: out.preset_id, in_today: out.in_today });
    } catch (e: any) { toast(e.message || "Could not change that", { error: true }); }
  };
  const rate = async (rating: number) => {
    tap();
    try {
      const out = await DS.rateDeck(d.id, rating);
      onPatch({ my_rating: out.my_rating, avg_rating: out.avg_rating, rating_count: out.rating_count });
    } catch { /* the stars stay as they were */ }
  };
  const askReset = async () => {
    try { setReset({ stage: "confirm", started: (await DS.deckProgress(d.id)).started }); } catch (e: any) { toast(e.message || "Could not check your progress", { error: true }); }
  };
  const doReset = async () => {
    setBusy(true);
    try { setReset({ stage: "done", op: await DS.resetDeck(d.id) }); onChanged(); } catch (e: any) { toast(e.message || "Could not reset the deck", { error: true }); }
    setBusy(false);
  };
  const undoReset = async () => {
    if (reset?.stage !== "done" || !reset.op.id) return;
    setBusy(true);
    try { await DS.undoBulk(reset.op.id); setReset(null); onChanged(); } catch (e: any) { toast(e.message || "Could not undo the reset", { error: true }); }
    setBusy(false);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 30 }}>
      <Text style={st.sheetMeta}>
        {plural(kids ? rollUp(node, "card_count") : d.card_count || 0, "card")}{kids ? ` · ${plural(kids, "sub-deck")}` : ""} · {dueN} due · {newN} new
      </Text>
      <Button kind="primary" icon="play" label="Study" onPress={() => onGo("/review", { deck: String(d.id) })} />
      <Button icon="cards" label="Every card" onPress={() => onGo("/review", { deck: String(d.id), all: "1" })} />

      <View style={st.optRow}>
        <Text style={st.optLabel}>Rating</Text>
        <View style={{ flexDirection: "row" }} accessibilityRole="radiogroup" accessibilityLabel="Rate this deck">
          {[1, 2, 3, 4, 5].map((star) => (
            <Pressable key={star} onPress={() => rate(star)} hitSlop={4} style={{ padding: 3 }} accessibilityRole="radio"
              accessibilityState={{ checked: d.my_rating === star }} accessibilityLabel={`${star} star${star === 1 ? "" : "s"}`}>
              <Icon name={star <= (d.my_rating || 0) ? "starFill" : "star"} size={24} color={star <= (d.my_rating || 0) ? colors.star : colors.subtle} />
            </Pressable>
          ))}
        </View>
        <Text style={st.optValue}>{(d.avg_rating || 0) > 0 ? `${d.avg_rating}${d.rating_count ? ` (${d.rating_count})` : ""}` : "No ratings"}</Text>
      </View>

      <Pressable onPress={() => { tap(); setPicking((v) => !v); }} style={st.optRow} accessibilityRole="button" accessibilityState={{ expanded: picking }}
        accessibilityLabel={`Settings for this deck: ${chosenPreset?.name || "My own settings"}`}>
        <Text style={st.optLabel}>Settings</Text>
        <Text style={[st.optValue, { flex: 1, textAlign: "right" }]} numberOfLines={1}>{chosenPreset?.name || "My own settings"}</Text>
        <Icon name={picking ? "down" : "right"} size={18} color={colors.muted} />
      </Pressable>
      {chosenPreset && !picking ? <Text style={st.hint}>{summary(chosenPreset.config)}</Text> : null}
      {picking ? (
        <View style={st.choices}>
          {[{ id: null as number | null, name: "My own settings", config: null }, ...presets].map((p) => {
            const on = (d.preset_id ?? null) === p.id;
            return (
              <Pressable key={p.id ?? "own"} style={st.choice} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={p.name}
                onPress={() => { tap(); setPicking(false); if (!on) put({ preset_id: p.id }); }}>
                <View style={{ flex: 1 }}>
                  <Text style={[st.choiceText, on && { color: colors.primary }]}>{p.name}</Text>
                  {p.config ? <Text style={st.hint}>{summary(p.config)}</Text> : null}
                </View>
                {on ? <Icon name="check" size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={st.optRow}>
        <Text style={[st.optLabel, { flex: 1 }]}>In Today, with its sub-decks</Text>
        <Switch value={d.in_today !== false} onValueChange={(v) => { tap(); put({ in_today: v }); }} accessibilityLabel="Include this deck in Today"
          trackColor={{ true: colors.primary, false: colors.border }} />
      </View>

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button small icon="chart" label="Statistics" onPress={() => onGo("/card-stats", { deck: String(d.id) })} />
        <Button small icon="search" label="Custom study" onPress={() => onGo("/custom-study", { deck: String(d.id) })} />
        <Button small icon="cards" label="Browse cards" onPress={() => onGo("/my-cards", { deck: String(d.id) })} />
      </View>

      {reset?.stage === "confirm" ? (
        <View style={st.resetBox}>
          <Text style={st.resetText}>{reset.started ? `Reset ${plural(reset.started, "card")} to new? Your review history is kept.` : "You haven't started this deck."}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {reset.started > 0 ? <Button small kind="danger" label={`Reset ${plural(reset.started, "card")}`} busy={busy} onPress={doReset} style={{ flex: 1 }} /> : null}
            <Button small label="Cancel" onPress={() => setReset(null)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : reset?.stage === "done" ? (
        <View style={st.resetBox}>
          <Text style={st.resetText}>{reset.op.summary || "Deck reset."}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {reset.op.id ? <Button small label="Undo" busy={busy} onPress={undoReset} style={{ flex: 1 }} /> : null}
            <Button small label="Done" onPress={() => setReset(null)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <Button icon="reset" label="Reset my progress" onPress={askReset} />
      )}
      {onRemove ? <Button kind="danger" icon="trash" label="Remove from my decks" onPress={onRemove} /> : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 30, fontWeight: "800", paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 8, letterSpacing: -0.4 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: gutter, paddingBottom: 12 },
  todayTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
  todayCounts: { color: colors.muted, fontSize: 14.5, fontWeight: "600", marginTop: 6, lineHeight: 21 },
  exam: { color: colors.primary, fontWeight: "700", marginTop: 6, fontSize: 14 },
  list: { paddingHorizontal: gutter, gap: 8 },
  deck: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingVertical: 12, paddingRight: 12, paddingLeft: 4 },
  sub: { backgroundColor: colors.faint },
  chev: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  chevSpace: { width: 12 },
  title: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  tag: { color: colors.subtle, fontSize: 12.5, fontWeight: "700" },
  in: { color: colors.subtle, fontSize: 13, marginTop: 1 },
  meta: { color: colors.muted, fontSize: 13.5, marginTop: 3 },
  sheetMeta: { color: colors.muted, fontSize: 14.5, marginBottom: 4 },
  optRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  optLabel: { color: colors.text, fontSize: 15, fontWeight: "700" },
  optValue: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  hint: { color: colors.muted, fontSize: 13, marginTop: 2 },
  choices: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  choice: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card },
  choiceText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  resetBox: { gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.warnBg },
  resetText: { color: colors.warnFg, fontSize: 14.5, lineHeight: 20 },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkText: { flex: 1, color: colors.text, fontSize: 15 },
  undoBar: { position: "absolute", left: gutter, right: gutter, bottom: 14, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, backgroundColor: colors.navy },
  undoText: { flex: 1, color: colors.onNavy, fontSize: 14.5 },
  undoBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.navyBtn },
  undoBtnText: { color: colors.onNavy, fontWeight: "800" },
}));
