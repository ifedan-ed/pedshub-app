// Library: the articles by topic, as the website's library browses them on
// a phone — one level at a time, folders first (each counting the articles
// inside it), then the articles filed at that level, with a way back up.
// Typing searches instead: titles at once, then the website's ranked search.
// Above the topics, Labs: the website's list of labs (frontend/src/lab/labs.js),
// each opening its lab screen at the website's own address.
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { learnArticleTitles } from "@/components/Markdown";
import { Card, Empty, ErrorBox, Loading, tap } from "@/components/ui";
import { SkeletonList, Waiting } from "@/components/Skeleton";
import { api } from "@/lib/api";
// A summary inside an article's row: its cross-references as their words.
import { plainLine as plain } from "@/lib/crossRefs";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { ArticleRow, Category } from "@/lib/types";
import { LABS_SHELF } from "@lab/labs";

type Lab = { id: string; name: string; to: string };
type Row = { kind: "folder"; cat: Category; count: number } | { kind: "article"; article: ArticleRow }
  | { kind: "shelf" } | { kind: "lab"; lab: Lab };
const LABS: readonly Lab[] = LABS_SHELF.items;
// The shelf's place in `path`, which otherwise holds category ids (numbers),
// so the two can never be confused.
const SHELF = `shelf:${LABS_SHELF.id}`;

const byTitle = (a: ArticleRow, b: ArticleRow) => (a.title || "").localeCompare(b.title || "", undefined, { numeric: true });

export default function Library() {
  const colors = useColors();
  const st = useStyles();
  const [text, setText] = useState("");
  const list = useQuery({ queryKey: ["articles"], queryFn: () => api.get<ArticleRow[]>("/articles/").then((l) => { learnArticleTitles(l); return l; }), staleTime: 600_000 });
  const cats = useQuery({ queryKey: ["categories", "exam"], queryFn: () => api.get<Category[]>("/question-categories/?scope=exam"), staleTime: 3_600_000 });
  const articles = useMemo(() => list.data || [], [list.data]);

  // --- browsing -------------------------------------------------------------
  const [path, setPath] = useState<(number | string)[]>([]);
  const childrenOf = useMemo(() => {
    const map: Record<number, Category[]> = {};
    for (const c of cats.data || []) (map[c.parent_id || 0] ||= []).push(c);
    for (const l of Object.values(map)) l.sort((a, b) => a.name.localeCompare(b.name));
    return map;
  }, [cats.data]);
  const known = useMemo(() => new Set((cats.data || []).map((c) => c.id)), [cats.data]);
  // Articles under a heading; at the top, the ones filed nowhere (or under a
  // heading this exam doesn't have), so nothing is unreachable.
  const articlesIn = useCallback((id: number) => articles.filter((a) => (id === 0 ? !a.category_id || !known.has(a.category_id) : a.category_id === id)).sort(byTitle),
    [articles, known]);
  // How many articles are behind each folder, everything beneath counted.
  const rollup = useMemo(() => {
    const totals: Record<number, number> = {};
    const walk = (c: Category): number => {
      let sum = articlesIn(c.id).length;
      for (const child of childrenOf[c.id] || []) sum += walk(child);
      totals[c.id] = sum;
      return sum;
    };
    for (const root of childrenOf[0] || []) walk(root);
    return totals;
  }, [childrenOf, articlesIn]);
  const byId = useMemo(() => Object.fromEntries((cats.data || []).map((c) => [c.id, c])), [cats.data]);
  const here = path.length ? path[path.length - 1] : 0;
  const nameOf = (id: number | string) => (id === SHELF ? LABS_SHELF.name : byId[id as number]?.name);
  const rows: Row[] = useMemo(() => here === SHELF ? LABS.map((lab) => ({ kind: "lab" as const, lab })) : [
    ...(here === 0 && LABS.length ? [{ kind: "shelf" as const }] : []),
    ...(childrenOf[here as number] || []).filter((c) => (rollup[c.id] ?? 0) > 0).map((cat) => ({ kind: "folder" as const, cat, count: rollup[cat.id] })),
    ...articlesIn(here as number).map((article) => ({ kind: "article" as const, article })),
  ], [childrenOf, here, rollup, articlesIn]);

  // Back on Android steps up a level before it leaves the library.
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!path.length) return false;
      setPath((p) => p.slice(0, -1));
      return true;
    });
    return () => sub.remove();
  }, [path.length]));

  // --- searching ------------------------------------------------------------
  // One letter matches half the library; the ranked search waits for a pause
  // in typing, as the website's does, and titles show until it answers.
  const term = text.trim().length >= 2 ? text.trim() : "";
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(term), 350); return () => clearTimeout(t); }, [term]);
  const ranked = useQuery({ queryKey: ["articles-search", debounced], queryFn: () => api.get<ArticleRow[]>(`/articles/?q=${encodeURIComponent(debounced)}`), enabled: !!debounced, staleTime: 300_000 });
  const instant = useMemo(() => (term ? articles.filter((a) => a.title.toLowerCase().includes(term.toLowerCase())) : []), [articles, term]);
  const matches = debounced === term && ranked.data ? ranked.data : instant;

  // From a search, the words go with it, marked where they are (as the website's ?q=).
  const openArticle = (a: ArticleRow) => router.push({ pathname: "/article/[ref]", params: term ? { ref: String(a.id), q: term } : { ref: String(a.id) } });

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={page}>
        <Text style={st.h1}>Library</Text>
        <View style={st.search}>
          <Icon name="search" size={18} color={colors.subtle} />
          <TextInput style={st.input} value={text} onChangeText={setText} placeholder="Search articles" placeholderTextColor={colors.subtle}
            autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" accessibilityLabel="Search articles" />
        </View>
      </View>
      {/* Offline with no article list saved, the folders still show: Labs works offline. */}
      {!list.data && !list.error && list.fetchStatus !== "paused" ? <SkeletonList /> : list.error && !list.data ? <ErrorBox message={(list.error as Error).message} onRetry={() => list.refetch()} /> : term ? (
        <FlatList
          data={matches}
          keyExtractor={(a) => String(a.id)}
          contentContainerStyle={{ ...page, padding: gutter, gap: 8, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={debounced === term && !ranked.isFetching ? <Empty icon="book" title={`Nothing matches “${term}”.`} /> : <Loading />}
          renderItem={({ item: a }) => (
            <Card testID={`article-${a.id}`} onPress={() => openArticle(a)} style={{ paddingVertical: 12 }}>
              <Text style={st.title}>{a.title}</Text>
              {a.summary ? <Text style={st.summary} numberOfLines={2}>{plain(a.summary)}</Text> : null}
            </Card>
          )}
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => (r.kind === "folder" ? `c${r.cat.id}` : r.kind === "article" ? `a${r.article.id}` : r.kind === "lab" ? `l${r.lab.id}` : SHELF)}
          contentContainerStyle={{ ...page, padding: gutter, paddingTop: 10, gap: 8, paddingBottom: 40 }}
          ListHeaderComponent={path.length ? (
            <View style={{ gap: 6, marginBottom: 4 }}>
              <Pressable onPress={() => { tap(); setPath((p) => p.slice(0, -1)); }} style={st.back} accessibilityRole="button"
                accessibilityLabel={`Back to ${path.length > 1 ? nameOf(path[path.length - 2]) : "Library"}`}>
                <Icon name="left" size={18} color={colors.primary} />
                <Text style={st.backText} numberOfLines={1}>{path.length > 1 ? nameOf(path[path.length - 2]) : "Library"}</Text>
              </Pressable>
              <Text style={st.level}>{nameOf(here)}</Text>
            </View>
          ) : null}
          ListEmptyComponent={!cats.data && !cats.error ? <Waiting query={cats} inset={false} /> : <Empty icon="book" title="Nothing filed here yet." />}
          // Labs is listed before the topics have come; they load under it.
          ListFooterComponent={here === 0 && !cats.data && !cats.error ? <Waiting query={cats} inset={false} rows={4} /> : null}
          renderItem={({ item: r }) => r.kind === "shelf" ? (
            <Pressable testID="library-labs" onPress={() => { tap(); setPath([SHELF]); }} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel={`${LABS_SHELF.name}, ${LABS.length} ${LABS.length === 1 ? "lab" : "labs"}`}>
              <Icon name="folder" size={22} color={colors.primary} />
              <Text style={st.folder} numberOfLines={2}>{LABS_SHELF.name}</Text>
              <Text style={st.count}>{LABS.length}</Text>
              <Icon name="right" size={18} color={colors.subtle} />
            </Pressable>
          ) : r.kind === "lab" ? (
            <Pressable testID={`lab-${r.lab.id}`} onPress={() => { tap(); router.push(r.lab.to as never); }} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel={`${r.lab.name} lab`}>
              <Icon name="flask" size={22} color={colors.primary} />
              <Text style={st.folder} numberOfLines={2}>{r.lab.name}</Text>
              <Icon name="right" size={18} color={colors.subtle} />
            </Pressable>
          ) : r.kind === "folder" ? (
            <Pressable onPress={() => { tap(); setPath((p) => [...p, r.cat.id]); }} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel={`${r.cat.name}, ${r.count} articles`}>
              <Icon name="folder" size={22} color={colors.primary} />
              <Text style={st.folder} numberOfLines={2}>{r.cat.name}</Text>
              <Text style={st.count}>{r.count}</Text>
              <Icon name="right" size={18} color={colors.subtle} />
            </Pressable>
          ) : (
            <Pressable testID={`article-${r.article.id}`} onPress={() => openArticle(r.article)} style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel={r.article.title}>
              <Icon name="book" size={22} color={colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={st.title}>{r.article.title}</Text>
                {r.article.summary ? <Text style={st.summary} numberOfLines={2}>{plain(r.article.summary)}</Text> : null}
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 30, fontWeight: "800", paddingHorizontal: gutter, paddingTop: 12, letterSpacing: -0.4 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, marginHorizontal: gutter, marginTop: 10 },
  input: { flex: 1, height: 44, color: colors.text, fontSize: 16 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingVertical: 6, paddingRight: 10, minHeight: 40 },
  backText: { color: colors.primary, fontSize: 15, fontWeight: "700", maxWidth: 280 },
  level: { color: colors.text, fontSize: 20, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingVertical: 13, paddingHorizontal: 14 },
  folder: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
  count: { color: colors.subtle, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  summary: { color: colors.muted, fontSize: 14, marginTop: 4, lineHeight: 19 },
}));
