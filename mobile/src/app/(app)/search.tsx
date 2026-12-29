// Search everything you can read: articles (with the sections that match),
// flashcard decks and pictures. Every result the search found is here: a
// section shows its first few and says how many more, and opens them all.
// (It used to show ten of each, and eight pictures, and say nothing.)
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { AuthImage } from "@/components/Figure";
import { Card, Empty, ErrorBox, Loading, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { plainLine } from "@/lib/crossRefs";
import { addSearch, clearSearches, fits, listSearches, removeSearch, type Search as Past } from "@/lib/searchHistory";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

type Results = {
  results: {
    article: { id: number; slug: string; title: string; snippet?: string; summary?: string }[];
    flashcard: { id: number; deck_id: number; title: string; cards: number; due: number; started: boolean }[];
    media: { id: number; path: string; title?: string; caption?: string; article_id?: number; article_title?: string }[];
  };
  total: number;
  counts?: { article?: number; flashcard?: number; media?: number };
  pool?: number;
};

//: How deep search looks per kind (the server's POOL, sent back as `pool`).
const POOL = 60;
//: How many of a kind show before "Show all".
const FIRST = { article: 10, flashcard: 10, media: 8 } as const;

// Recent searches: the account's, on the server, the same list as the
// website's search panel (lib/searchHistory). AsyncStorage is only where the
// phone's old list is read from, once, to move it up.

// A result's words inside its card: cross-references as their words, no marks.
const plain = plainLine;

export default function Search() {
  const colors = useColors();
  const st = useStyles();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  const res = useQuery({ queryKey: ["search", q], queryFn: () => api.get<Results>(`/search?q=${encodeURIComponent(q)}&limit=${POOL}`), enabled: q.length >= 2 });
  const r = res.data?.results;
  const [history, setHistory] = useState<Past[]>([]);
  // Unreadable is simply none shown (no list kept on the phone instead).
  const reload = () => { listSearches(AsyncStorage).then(setHistory).catch(() => setHistory([])); };
  useEffect(reload, []);
  // A search joins the list as on the website, and only then: when it is
  // searched for (the keyboard's search key; the website's Enter, whose
  // results page records it once it has found something), or when one of its
  // results is opened (the website's suggestion followed). Never as the words
  // are typed: a pause on "feb" on the way to "febrile" is not a search. Once
  // per search, and a failure to record it leaves the list as it was.
  const [submitted, setSubmitted] = useState("");
  const recorded = useRef("");
  const remember = (words: string) => {
    if (!fits(words) || recorded.current === words) return;
    recorded.current = words;
    addSearch(words, AsyncStorage).then(setHistory).catch(() => {});
  };
  // Searched for at once (no pause to wait for), and recorded when its
  // results come with something in them; typing again un-submits it.
  const submit = () => { const words = text.trim(); setQ(words); setSubmitted(words); };
  const type = (next: string) => { setText(next); setSubmitted(""); };
  useEffect(() => { if (submitted && submitted === q && res.data?.total) remember(q); }, [submitted, q, res.data?.total]);
  const opening = () => remember(q);
  // Off the list at once, everywhere on the server; a failure shows the
  // server's list again.
  // Whatever is taken off can be recorded again, as on the website.
  const clearHistory = () => { recorded.current = ""; setHistory([]); clearSearches().catch(reload); };
  const forget = (id: number) => { recorded.current = ""; setHistory((h) => h.filter((p) => p.id !== id)); removeSearch(id).catch(reload); };
  // Which kinds are opened out to every result, for the search they were
  // opened in: a new search starts closed again.
  const [opened, setOpened] = useState<{ q: string; kinds: Record<string, boolean> }>({ q: "", kinds: {} });
  const all = opened.q === q ? opened.kinds : {};
  const open = (kind: string) => setOpened({ q, kinds: { ...all, [kind]: true } });
  const pool = res.data?.pool || POOL;
  const shown = <T,>(kind: keyof typeof FIRST, rows: T[]) => (all[kind] ? rows : rows.slice(0, FIRST[kind]));
  const title = (label: string, kind: keyof typeof FIRST, n: number) => {
    const counted = res.data?.counts?.[kind] ?? n;
    return `${label} (${counted}${counted >= pool ? "+" : ""})`;
  };
  const more = (kind: keyof typeof FIRST, rows: unknown[]) => (rows.length > FIRST[kind] && !all[kind] ? (
    <Pressable onPress={() => open(kind)} style={st.more} accessibilityRole="button">
      <Text style={st.moreText}>{`Show all ${rows.length}`}</Text>
    </Pressable>
  ) : all[kind] && (res.data?.counts?.[kind] ?? 0) >= pool ? (
    <Text style={[st.snippet, { paddingHorizontal: 4 }]}>{`These are the ${pool} closest matches; there may be more. Add words to narrow the search.`}</Text>
  ) : null);

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <View style={st.search}>
          <Icon name="search" size={18} color={colors.subtle} />
          <TextInput style={st.input} value={text} onChangeText={type} autoFocus placeholder="Search PedsHub" placeholderTextColor={colors.subtle}
            autoCorrect={false} returnKeyType="search" onSubmitEditing={submit} clearButtonMode="while-editing" />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {q.length < 2 ? (history.length ? (
          <View style={st.list}>
            <View style={st.histHead}>
              <Text style={st.histTitle}>Search history</Text>
              <Pressable onPress={clearHistory} hitSlop={8} accessibilityRole="button"><Text style={st.moreText}>Clear</Text></Pressable>
            </View>
            {history.map((past) => (
              <View key={past.id} style={st.histRow}>
                <Pressable onPress={() => { setText(past.query); setQ(past.query); }} style={st.histTap} accessibilityRole="button" accessibilityLabel={`Search again: ${past.query}`}>
                  <Icon name="search" size={16} color={colors.subtle} />
                  <Text style={st.histText} numberOfLines={1}>{past.query}</Text>
                </Pressable>
                <Pressable onPress={() => forget(past.id)} hitSlop={10} style={st.histRemove} accessibilityRole="button" accessibilityLabel={`Remove ${past.query}`}>
                  <Icon name="x" size={16} color={colors.subtle} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : <Empty icon="search" title="Search articles, flashcards and pictures" />) :
          res.isLoading ? <Loading /> : res.error && !res.data ? <ErrorBox message={(res.error as Error).message} onRetry={() => res.refetch()} /> :
          !res.data?.total ? <Empty title="Nothing found" text="Try other words." /> : (
            <>
              {r?.article.length ? (
                <>
                  <SectionTitle title={title("Articles", "article", r.article.length)} />
                  <View style={st.list}>
                    {/* The words searched for go with it, marked where they are (the website's ?q=). */}
                    {shown("article", r.article).map((a) => (
                      <Card key={a.id} onPress={() => { opening(); router.push({ pathname: "/article/[ref]", params: { ref: String(a.id), q } }); }} style={{ paddingVertical: 12 }}>
                        <Text style={st.title}>{a.title}</Text>
                        {a.snippet || a.summary ? <Text style={st.snippet} numberOfLines={2}>{plain(a.snippet || a.summary)}</Text> : null}
                      </Card>
                    ))}
                    {more("article", r.article)}
                  </View>
                </>
              ) : null}
              {r?.flashcard.length ? (
                <>
                  <SectionTitle title={title("Flashcards", "flashcard", r.flashcard.length)} />
                  <View style={st.list}>
                    {shown("flashcard", r.flashcard).map((f) => (
                      <Card key={f.id} onPress={() => { opening(); router.push("/cards"); }} style={{ paddingVertical: 12 }}>
                        <Text style={st.title}>{f.title}</Text>
                        <Text style={st.snippet}>{f.cards} cards{f.started ? (f.due ? ` · ${f.due} due` : " · in your reviews") : ""}</Text>
                      </Card>
                    ))}
                    {more("flashcard", r.flashcard)}
                  </View>
                </>
              ) : null}
              {/* As on the website: the question, carried to AI Mode (Dr Ike), which
                  puts it in the box ready to send. */}
              <View style={st.list}>
                <Card onPress={() => router.push({ pathname: "/ai", params: { ask: q } })} style={st.ask}>
                  <Text style={st.title}>Ask the tutor</Text>
                  <Text style={st.askQ} numberOfLines={2}>{`“${q}”`}</Text>
                  <Text style={st.snippet}>Get a personalized answer in AI Mode.</Text>
                  <Text style={st.askGo}>Ask the tutor →</Text>
                </Card>
              </View>
              {r?.media.length ? (
                <>
                  <SectionTitle title={title("Pictures", "media", r.media.length)} />
                  <View style={st.list}>
                    {shown("media", r.media).map((m) => (
                      // As on the website: the picture opens full-size in the
                      // figure viewer, here; its words open the article it
                      // belongs to (a picture in no article has only the viewer).
                      <Card key={m.id}>
                        <AuthImage path={m.path} maxWidth={320} alt={plain(m.caption || m.title) || null} onOpen={opening} />
                        <Pressable disabled={!m.article_id} accessibilityRole={m.article_id ? "link" : undefined}
                          onPress={() => { if (!m.article_id) return; opening(); router.push({ pathname: "/article/[ref]", params: { ref: String(m.article_id) } }); }}>
                          <Text style={st.snippet} numberOfLines={2}>{plain(m.caption || m.title)}</Text>
                          {m.article_title ? <Text style={st.where} numberOfLines={1}>{`In ${m.article_title} ›`}</Text> : null}
                        </Pressable>
                      </Card>
                    ))}
                    {more("media", r.media)}
                  </View>
                </>
              ) : null}
            </>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, marginRight: 8 },
  input: { flex: 1, height: 44, color: colors.text, fontSize: 16 },
  list: { paddingHorizontal: gutter, gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  snippet: { color: colors.muted, fontSize: 14, marginTop: 4, lineHeight: 19 },
  where: { color: colors.primary, fontSize: 14, fontWeight: "600", marginTop: 4 },
  ask: { paddingVertical: 12, marginTop: 14 },
  histHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 2, paddingHorizontal: 4 },
  histTitle: { color: colors.muted, fontSize: 12.5, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
  histRow: { flexDirection: "row", alignItems: "center", borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  histTap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingLeft: 14, paddingRight: 4 },
  histRemove: { paddingVertical: 12, paddingHorizontal: 12 },
  histText: { flex: 1, color: colors.text, fontSize: 15.5 },
  askQ: { color: colors.text, fontSize: 15, fontWeight: "600", marginTop: 6 },
  askGo: { color: colors.primary, fontSize: 15, fontWeight: "700", marginTop: 8 },
  more: { alignSelf: "flex-start", paddingVertical: 8, paddingHorizontal: 4 },
  moreText: { color: colors.primary, fontWeight: "700", fontSize: 14.5 },
}));
