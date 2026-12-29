// Build a session with the website's choices (AMBOSS's): topics by systems,
// topics, disciplines, diseases, articles or saved questions, found with one
// search across them all; a title; adaptive or random; experimental questions
// or not (the learner's own setting, lib/experimental.ts); difficulty (with what
// each would give); status; how many; study or exam mode, with an optional
// time limit. Counted and made by the same API calls as the website's
// builder (lib/sessions.ts), laid out for a phone.
import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { KeyboardRoom, useFieldInView } from "@/components/KeyboardRoom";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { Button, Segmented, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { includesExperimental, loadSettings, saveIncludeExperimental, type Settings } from "@/lib/experimental";
import { count as countQuestions, sessionTitle, startSession, type Difficulty, type Filters, type State } from "@/lib/sessions";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { ArticleRow, Category } from "@/lib/types";
import { LengthHint, tooLong } from "@/components/LengthHint";

/** The longest session title the server takes. */
const TITLE_MAX = 200;

type Tag = { id: number; name: string; count?: number; parent_id?: number | null };
type Tags = { subjects: Tag[]; diseases: Tag[]; systems: Tag[] };
type Facet = "systems" | "topics" | "disciplines" | "diseases" | "articles" | "saved";
type Item = { id: number; name: string; count?: number | null; depth?: number };

const DIFFICULTIES: [Difficulty, string][] = [["", "Any"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]];
const STATES: [State, string][] = [["all", "All"], ["unused", "Unused"], ["incorrect", "Incorrect"], ["bookmarked", "Saved"]];

/** "All", one name, or the first name and +N, as the website's rows say it. */
function summary(names: string[]): { text: string; more: number } {
  return { text: names.length ? names[0] : "All", more: Math.max(0, names.length - 1) };
}

export default function NewSession() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const cats = useQuery({ queryKey: ["categories", "exam"], queryFn: () => api.get<Category[]>("/question-categories/?scope=exam"), staleTime: 3_600_000 });
  const tags = useQuery({ queryKey: ["tags"], queryFn: () => api.get<Tags>("/tags"), staleTime: 3_600_000 });
  const arts = useQuery({ queryKey: ["articles"], queryFn: () => api.get<ArticleRow[]>("/articles/"), staleTime: 600_000 });

  // Set up as the website's links set its builder: a topic, a system or an
  // article to practise, a count, adaptive (Analysis, Home).
  const preset = useLocalSearchParams<{ category?: string; system?: string; article?: string; count?: string; adaptive?: string }>();
  const ids = (v?: string) => [...new Set((v || "").split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
  const [categoryIds, setCategoryIds] = useState<number[]>(() => ids(preset.category));
  const [tagIds, setTagIds] = useState<number[]>([]);
  // The website's rule: a system is a fact about the topic, so it travels as
  // system_ids. Sending it as a tag asks for keyword links no question has.
  const [systemIds, setSystemIds] = useState<number[]>(() => ids(preset.system));
  const [articleIds, setArticleIds] = useState<number[]>(() => ids(preset.article));
  const [state, setState] = useState<State>("all");
  const [difficulty, setDifficulty] = useState<Difficulty>("");
  const [title, setTitle] = useState(() => sessionTitle("Custom test"));
  const [adaptive, setAdaptive] = useState(preset.adaptive === "1");
  // 1–200 questions, as the server takes (docs/limits.md).
  const [count, setCount] = useState(() => Math.min(200, Math.max(1, Number(preset.count) || 20)));
  const [mode, setMode] = useState<"learning" | "timed">("learning");
  // The website's "More": in an exam, a time limit in minutes, optional.
  // Left empty, the server times the exam at its own pace per question.
  const [more, setMore] = useState(false);
  const [minutesText, setMinutesText] = useState("");
  // Opened, More is scrolled into view: it opens at the foot of the page.
  const showMore = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const fieldInView = useFieldInView(scroll);
  const minutes = Number(minutesText) || null;
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Facet | null>(null);
  const [busy, setBusy] = useState(false);

  // Experimental questions (new, still being reviewed): the learner's own
  // setting, on unless turned off. The server leaves them out of the count
  // and the session when off, so the count is asked for again once saved.
  const settings = useQuery({ queryKey: ["me-settings"], queryFn: loadSettings });
  const experimental = includesExperimental(settings.data);
  const flipExperimental = async (on: boolean) => {
    tap();
    try {
      await saveIncludeExperimental(on, (v) => qc.setQueryData<Settings>(["me-settings"], (s) => ({ ...s, include_experimental: v })));
      qc.invalidateQueries({ queryKey: ["builder-count"] });
    } catch (e: any) {
      toast(e.message, { error: true });
    }
  };

  const filters: Filters = { state, difficulty, categoryIds, tagIds, systemIds, articleIds };
  const counted = useQuery({ queryKey: ["builder-count", filters], queryFn: () => countQuestions(filters) });
  const available = counted.data?.count ?? null;
  const take = available != null && available > 0 ? Math.min(count, available, 200) : count;

  const systemTags = useMemo(() => tags.data?.systems || [], [tags.data]);
  const subjectTags = useMemo(() => tags.data?.subjects || [], [tags.data]);
  const diseaseTags = useMemo(() => tags.data?.diseases || [], [tags.data]);
  const tagName = useMemo(() => new Map([...systemTags, ...subjectTags, ...diseaseTags].map((t) => [t.id, t.name])), [systemTags, subjectTags, diseaseTags]);
  const catName = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c.name])), [cats.data]);
  const toggle = (list: number[], set: (v: number[]) => void) => (id: number, on: boolean) => set(on ? [...new Set([...list, id])] : list.filter((v) => v !== id));
  const toggleCat = toggle(categoryIds, setCategoryIds);
  const toggleTag = toggle(tagIds, setTagIds);
  const toggleSystem = toggle(systemIds, setSystemIds);
  const toggleArt = toggle(articleIds, setArticleIds);
  const inGroup = (group: Tag[]) => tagIds.filter((id) => group.some((t) => t.id === id)).map((id) => tagName.get(id) || "");

  const rows: [Facet, string, { text: string; more: number }][] = [
    ["systems", "Systems", summary(systemIds.map((id) => tagName.get(id) || ""))],
    ["topics", "Topics", summary(categoryIds.map((id) => catName.get(id) || ""))],
    ["disciplines", "Disciplines", summary(inGroup(subjectTags))],
    ["diseases", "Diseases", summary(inGroup(diseaseTags))],
    ["articles", "Articles", summary(articleIds.map((id) => (arts.data || []).find((a) => a.id === id)?.title || ""))],
    ["saved", "Saved questions", summary(state === "bookmarked" ? ["Favourites"] : [])],
  ];

  // One search across every facet, as the website's filter search.
  const hits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return null;
    const out: { key: string; name: string; facet: string; on: boolean; flip: (on: boolean) => void }[] = [];
    for (const c of cats.data || []) if (c.name.toLowerCase().includes(q)) out.push({ key: `c${c.id}`, name: c.name, facet: "Topics", on: categoryIds.includes(c.id), flip: (on) => toggleCat(c.id, on) });
    for (const [group, facet, p] of [[systemTags, "Systems", "y"], [subjectTags, "Disciplines", "s"], [diseaseTags, "Diseases", "d"]] as const) {
      for (const t of group) if (t.name.toLowerCase().includes(q)) {
        const isSystem = facet === "Systems";
        out.push({ key: `${p}${t.id}`, name: t.name, facet,
          on: (isSystem ? systemIds : tagIds).includes(t.id),
          flip: (on) => (isSystem ? toggleSystem : toggleTag)(t.id, on) });
      }
    }
    for (const a of arts.data || []) if ((a.title || "").toLowerCase().includes(q)) out.push({ key: `a${a.id}`, name: a.title, facet: "Articles", on: articleIds.includes(a.id), flip: (on) => toggleArt(a.id, on) });
    return out.slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, cats.data, tags.data, arts.data, categoryIds, tagIds, systemIds, articleIds]);

  const reset = () => { tap(); setCategoryIds([]); setTagIds([]); setSystemIds([]); setArticleIds([]); if (state === "bookmarked") setState("all"); };

  const create = async () => {
    if (!available) return;
    if (!title.trim()) { toast("Give the test a title", { error: true }); return; }
    setBusy(true);
    try {
      const id = await startSession({ ...filters, title, count: take, mode, timeLimit: mode === "timed" ? minutes : null, adaptive }, available);
      qc.invalidateQueries({ queryKey: ["sessions"] });
      router.replace({ pathname: "/session/[quizId]", params: { quizId: String(id) } });
    } catch (e: any) {
      toast(e.message, { error: true });
      qc.invalidateQueries({ queryKey: ["builder-count"] });
      setBusy(false);
    }
  };

  const diffCount = (d: Difficulty) => (d && counted.data?.difficulties ? counted.data.difficulties[d] : null);

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.h1}>New session</Text>
        <Pressable onPress={reset} style={st.reset} accessibilityRole="button" accessibilityLabel="Reset all topics">
          <Icon name="reset" size={18} color={colors.primary} /><Text style={st.resetText}>Reset</Text>
        </Pressable>
      </View>
      <KeyboardRoom>
        <ScrollView ref={scroll} {...fieldInView} contentContainerStyle={{ ...page, padding: gutter, gap: 18, paddingBottom: 30 }} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => { if (showMore.current) { showMore.current = false; scroll.current?.scrollToEnd({ animated: true }); } }}>
          <View style={{ gap: 8 }}>
            <Text style={st.label}>Topics</Text>
            <View style={st.search}>
              <Icon name="search" size={18} color={colors.subtle} />
              <TextInput style={st.searchInput} value={search} onChangeText={setSearch} placeholder="E.g. cardiology, seizures, jaundice"
                placeholderTextColor={colors.subtle} autoCorrect={false} accessibilityLabel="Filter search" />
            </View>
            {hits ? (
              <View style={st.card}>
                {hits.length ? hits.map((h) => (
                  <CheckRow key={h.key} testID={`hit-${h.key}`} label={h.name} tag={h.facet} on={h.on} onPress={() => h.flip(!h.on)} />
                )) : <Text style={st.none}>Nothing matches “{search.trim()}”.</Text>}
              </View>
            ) : null}
            <View style={st.card}>
              {rows.map(([facet, label, sum], i) => (
                <Pressable key={facet} onPress={() => { tap(); setOpen(facet); }} style={[st.facet, i > 0 && st.line]}
                  accessibilityRole="button" accessibilityLabel={`${label}: ${sum.text}${sum.more ? ` and ${sum.more} more` : ""}`}>
                  <Text style={st.plus}>+</Text>
                  <Text style={st.facetLabel}>{label}</Text>
                  <Text style={[st.facetValue, sum.text !== "All" && st.chip]} numberOfLines={1}>{sum.text}</Text>
                  {sum.more ? <Text style={[st.chip, st.more]}>+{sum.more}</Text> : null}
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ gap: 12 }}>
            <Text style={st.label}>Test criteria</Text>
            <TextInput style={st.input} value={title} onChangeText={setTitle} accessibilityLabel="Test title" placeholder="Test title" placeholderTextColor={colors.subtle} />
            <LengthHint text={title} max={TITLE_MAX} />
            <View style={st.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={st.switchLabel}>Adaptive session</Text>
                <Text style={st.hint}>Questions prioritized by impact</Text>
              </View>
              <Switch value={adaptive} onValueChange={(v) => { tap(); setAdaptive(v); }} accessibilityLabel="Adaptive session" trackColor={{ true: colors.primary, false: colors.border }} />
            </View>
            <View style={st.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={st.switchLabel}>Include experimental questions</Text>
                <Text style={st.hint}>New questions still being reviewed</Text>
              </View>
              <Switch value={experimental} onValueChange={flipExperimental} accessibilityLabel="Include experimental questions" testID="include-experimental" trackColor={{ true: colors.primary, false: colors.border }} />
            </View>
            <Text style={st.sub}>Difficulty</Text>
            <View style={st.chips}>
              {DIFFICULTIES.map(([d, name]) => {
                const n = diffCount(d);
                const on = difficulty === d;
                const empty = d !== "" && n === 0 && !on;
                return (
                  <Pressable key={d || "any"} onPress={() => { if (!empty) { tap(); setDifficulty(d); } }} disabled={empty}
                    style={[st.dchip, on && st.dchipOn, empty && { opacity: 0.4 }]} accessibilityRole="button" accessibilityState={{ selected: on, disabled: empty }}
                    accessibilityLabel={`Difficulty ${name}${n != null ? `, ${n}` : ""}`}>
                    <Text style={[st.dchipText, on && { color: colors.primary }]}>{name}</Text>
                    {n != null ? <Text style={[st.dchipCount, on && { color: colors.primary }]}>{n.toLocaleString()}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            <Text style={st.sub}>Status</Text>
            <Segmented value={state} onChange={setState} options={STATES} />
            <Text style={st.sub}>How many</Text>
            <View style={st.countRow}>
              <Stepper value={take} min={1} max={Math.min(200, available || 200)} step={5} label="Number of questions" onChange={setCount} />
              <Text style={st.hint}>{available == null ? "Counting…" : available === 0 ? "No questions match these filters." : `of ${available.toLocaleString()} available`}</Text>
            </View>
            <Text style={st.sub}>Test type</Text>
            <Segmented value={mode} onChange={setMode} options={[["learning", "Study mode"], ["timed", "Exam mode"]]} />
            {mode === "timed" ? (
              <View style={{ gap: 8 }}>
                <Pressable onPress={() => { tap(); showMore.current = !more; setMore(!more); }} style={st.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }} testID="more">
                  <Text style={st.moreText}>More</Text>
                  <View style={more ? { transform: [{ rotate: "180deg" }] } : undefined}><Icon name="down" size={16} color={colors.primary} /></View>
                </Pressable>
                {more ? (
                  <View style={{ gap: 6 }}>
                    <Text style={st.sub}>Time limit (minutes, optional)</Text>
                    <TextInput style={st.minutes} value={minutesText} onChangeText={(t) => setMinutesText(t.replace(/[^0-9]/g, "").slice(0, 3))}
                      keyboardType="number-pad" accessibilityLabel="Time limit in minutes" testID="time-limit" />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>
        <View style={st.foot}>
          <View style={st.footIn}>
            <Button kind="primary" icon="play" label={available ? `Create test · ${take} question${take === 1 ? "" : "s"}` : "Create test"} busy={busy} disabled={!available || !title.trim() || tooLong(title, TITLE_MAX)} onPress={create} />
          </View>
        </View>
      </KeyboardRoom>

      <Sheet open={open != null} tall onClose={() => setOpen(null)} title={open ? rows.find((r) => r[0] === open)?.[1] || "" : ""}>
        {open === "saved" ? (
          <View style={{ padding: 8 }}>
            <CheckRow label="Only my saved questions" on={state === "bookmarked"} onPress={() => setState(state === "bookmarked" ? "all" : "bookmarked")} />
          </View>
        ) : open ? (
          <FacetList
            items={open === "topics" ? tree(cats.data || []) : open === "articles" ? (arts.data || []).map((a) => ({ id: a.id, name: a.title }))
              : (open === "systems" ? systemTags : open === "disciplines" ? subjectTags : diseaseTags).map((t) => ({ id: t.id, name: t.name, count: t.count ?? null }))}
            tree={open === "topics" ? cats.data || [] : null}
            isOn={(id) => (open === "topics" ? categoryIds : open === "articles" ? articleIds : open === "systems" ? systemIds : tagIds).includes(id)}
            flip={(id, on) => (open === "topics" ? toggleCat : open === "articles" ? toggleArt : open === "systems" ? toggleSystem : toggleTag)(id, on)}
            onReset={() => {
              if (open === "topics") setCategoryIds([]);
              else if (open === "articles") setArticleIds([]);
              else if (open === "systems") setSystemIds([]);
              else {
                const group = new Set((open === "disciplines" ? subjectTags : diseaseTags).map((t) => t.id));
                setTagIds(tagIds.filter((id) => !group.has(id)));
              }
            }}
            onDone={() => setOpen(null)}
          />
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

/** The topic tree in order, each with how deep it sits. */
function tree(cats: Category[]): Item[] {
  const kids = new Map<number, Category[]>();
  for (const c of cats) kids.set(c.parent_id || 0, [...(kids.get(c.parent_id || 0) || []), c]);
  for (const l of kids.values()) l.sort((a, b) => a.name.localeCompare(b.name));
  const out: Item[] = [];
  const walk = (id: number, depth: number) => { for (const c of kids.get(id) || []) { out.push({ id: c.id, name: c.name, count: c.question_count, depth }); walk(c.id, depth + 1); } };
  walk(0, 0);
  return out;
}

function FacetList({ items, tree: cats, isOn, flip, onReset, onDone }: {
  items: Item[]; tree: Category[] | null; isOn: (id: number) => boolean; flip: (id: number, on: boolean) => void; onReset: () => void; onDone: () => void;
}) {
  const colors = useColors();
  const st = useStyles();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return items;
    if (!cats) return items.filter((i) => i.name.toLowerCase().includes(n));
    // A topic shows when it or anything beneath it matches, as on the website.
    const kids = new Map<number, number[]>();
    for (const c of cats) kids.set(c.parent_id || 0, [...(kids.get(c.parent_id || 0) || []), c.id]);
    const names = new Map(cats.map((c) => [c.id, c.name.toLowerCase()]));
    const memo = new Map<number, boolean>();
    const hit = (id: number): boolean => {
      if (memo.has(id)) return memo.get(id)!;
      const v = (names.get(id) || "").includes(n) || (kids.get(id) || []).some(hit);
      memo.set(id, v);
      return v;
    };
    return items.filter((i) => hit(i.id));
  }, [items, cats, q]);
  return (
    <View style={{ flex: 1 }}>
      <View style={[st.search, { margin: 12 }]}>
        <Icon name="search" size={18} color={colors.subtle} />
        <TextInput style={st.searchInput} value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={colors.subtle} autoCorrect={false} accessibilityLabel="Search this list" />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(i) => String(i.id)}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={30}
        ListEmptyComponent={<Text style={st.none}>Nothing matches that search.</Text>}
        renderItem={({ item }) => <CheckRow label={item.name} count={item.count} depth={item.depth} on={isOn(item.id)} onPress={() => flip(item.id, !isOn(item.id))} />}
      />
      <View style={st.sheetFoot}>
        <Button label="Reset" onPress={onReset} style={{ flex: 1 }} />
        <Button kind="primary" label="Done" onPress={onDone} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function CheckRow({ label, on, onPress, count, depth = 0, tag, testID }: { label: string; on: boolean; onPress: () => void; count?: number | null; depth?: number; tag?: string; testID?: string }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <Pressable testID={testID} onPress={() => { tap(); onPress(); }} style={[st.check, { paddingLeft: 14 + depth * 18 }]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={15} color={colors.onFill} strokeWidth={3} /> : null}</View>
      <Text style={st.checkText} numberOfLines={2}>{label}</Text>
      {tag ? <Text style={st.tag}>{tag}</Text> : null}
      {count != null ? <Text style={st.count}>{count.toLocaleString()}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h1: { flex: 1, color: colors.text, fontSize: 22, fontWeight: "800" },
  reset: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, height: 40 },
  resetText: { color: colors.primary, fontWeight: "700", fontSize: 15 },
  label: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sub: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 4 },
  hint: { color: colors.muted, fontSize: 13.5 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12 },
  searchInput: { flex: 1, height: 42, color: colors.text, fontSize: 15.5 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  facet: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 14 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  plus: { color: colors.primary, fontSize: 20, fontWeight: "700", width: 16 },
  facetLabel: { flex: 1, color: colors.text, fontSize: 15.5, fontWeight: "600" },
  facetValue: { color: colors.muted, fontSize: 14, maxWidth: 150 },
  chip: { color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, overflow: "hidden", fontWeight: "700" },
  more: { fontSize: 12.5, paddingHorizontal: 7 },
  input: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 15.5, color: colors.text },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 10 },
  switchLabel: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  moreBtn: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", height: 36 },
  moreText: { color: colors.primary, fontSize: 14, fontWeight: "800", letterSpacing: 0.5, textTransform: "uppercase" },
  minutes: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 16, color: colors.text, backgroundColor: colors.card },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dchip: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  dchipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  dchipText: { color: colors.muted, fontWeight: "700", fontSize: 14.5 },
  dchipCount: { color: colors.subtle, fontWeight: "700", fontSize: 12.5 },
  countRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, padding: 12 },
  none: { color: colors.muted, fontSize: 14.5, padding: 14 },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingRight: 14, paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkText: { flex: 1, color: colors.text, fontSize: 15 },
  tag: { color: colors.muted, fontSize: 12, fontWeight: "700", backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  count: { color: colors.subtle, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sheetFoot: { flexDirection: "row", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: colors.border },
}));
