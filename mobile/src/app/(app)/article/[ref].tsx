// Reading an article: its sections in the version you choose (Summary,
// Long, Clinical — whichever it has), a contents list that jumps to a
// section, and "I've read this" at the end. The text is drawn a piece at a
// time as it comes on screen, so the longest article opens as quickly as a
// short one. Opened from a study plan's block, it is framed by the block, as
// the website's CourseReadPage: read on arrival, and the way on to the
// block's next article. Opened from a search, the words searched for are
// marked wherever they are in the text, as on the website, and it opens at
// the first of them.
//
// Listen reads the version on screen aloud, as the website's does
// (components/listen): the player docked at the foot, the sentence being
// read lit in yellow and kept in sight, a tap on a sentence reading from
// there. The introduction (the article's own text above its sections) is
// drawn under the summary, as on the website, so it is lit when it is read.
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewToken } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { BackToReading } from "@/components/listen/BackToReading";
import { ListenDock } from "@/components/listen/ListenDock";
import { SpokenText } from "@/components/listen/SpokenText";
import { useArticleListen, type ListenRow } from "@/components/listen/useArticleListen";
import { learnArticleTitles, Markdown, markdownPiecesOf, searchHitsIn } from "@/components/Markdown";
import { PlanCrumbs, PlanReadingFoot, usePlanReading } from "@/components/PlanReading";
import { SaveButton } from "@/components/SaveToCollection";
import { Sheet } from "@/components/Sheet";
import { Button, ErrorBox, Loading, Segmented, tap, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { loadArticle } from "@/lib/articles";
import { anchor, anchorRef } from "@/lib/listen/anchors";
import * as paint from "@/lib/listen/paint";
import { INTRO } from "@/lib/listen/plan";
import { send } from "@/lib/outbox";
import { learnPictureSizes } from "@/lib/pictureShape";
import { hitPattern } from "@/lib/searchHit";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { Section } from "@/lib/types";

const VIEWS: [string, string][] = [["short", "Summary"], ["long", "Long"], ["clinical", "Clinical"]];

/** A jump (Contents, a search's first word) is put right this many times
 * at most, SETTLE_MS apart, once its scroll has settled. */
const SETTLE_TRIES = 6;
const SETTLE_MS = 300;
/** ...and waits this many turns more, at most, for its row to be drawn at
 * all (each turn jumps to it again): 12 x 300 ms, enough for a jump from the
 * top of the longest articles to their last section. */
const SETTLE_UNDRAWN = 12;

// What the list draws: a section's title, or a piece of its text (the last
// piece closes the section). `section` is the Listen section it belongs to
// (lib/listen/plan: `intro` for the introduction).
type Row = { key: string; section: string; title: string; sub: boolean } | { key: string; section: string; text: string; last: boolean };

/** A section's title row: lit when Listen reads it, with a bar beside it while its section is being read. */
/** A paragraph on the screen: its row, its anchor, and how far its top is below the list's. */
type Place = { index: number; id: string; off: number; height: number };

const TitleRow = memo(function TitleRow({ rowKey, section, title, sub }: { rowKey: string; section: string; title: string; sub: boolean }) {
  const reading = useSyncExternalStore(
    useCallback((fn: () => void) => paint.subscribe("*", fn), []),
    () => paint.listening() && paint.readingSection() === section,
    () => false,
  );
  const st = useStyles();
  return (
    <View ref={anchorRef(`${rowKey}:row`)} collapsable={false} style={sub ? st.h3Box : st.h2Box}>
      <View ref={anchorRef(`${rowKey}:b0`)} collapsable={false} style={[st.titleBar, reading && st.titleBarOn]} testID={reading ? "listen-section" : undefined}>
        <SpokenText section={section} nodeKey={rowKey} text={title} style={sub ? st.h3 : st.h2} />
      </View>
    </View>
  );
});

export default function ArticleScreen() {
  const colors = useColors();
  const st = useStyles();
  const { ref, plan, link, section, q: searched } = useLocalSearchParams<{ ref: string; plan?: string; link?: string; section?: string; q?: string }>();
  const inPlan = usePlanReading(plan, link);
  const qc = useQueryClient();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // The room between the screen's sides: a folding iPhone keeps a strip down one side for the clock.
  const width = useWindowDimensions().width - insets.left - insets.right;
  // The library list names the articles this one links to (the text picks
  // the names up itself), so its loading never redraws this screen.
  useQuery({ queryKey: ["articles"], queryFn: () => api.get<{ id: number; slug: string; title: string }[]>("/articles/").then((l) => { learnArticleTitles(l); return l; }), staleTime: 600_000, notifyOnChangeProps: [] });
  // Not refreshed while its text is open (app/_layout.tsx): read afresh next time.
  const q = useQuery({ queryKey: ["article", ref], queryFn: () => loadArticle(ref), meta: { reading: true } });
  const a = q.data;
  // Its figures' sizes, sent beside the text, so each picture's box is the
  // picture's size before it has loaded (lib/pictureShape). Kept by the
  // pictures themselves, not handed to the text, which would draw it again.
  learnPictureSizes(a?.figure_dims);
  const sections = useMemo(() => (a?.sections || []).map((s) => ({ ...s, variant: s.variant || "long" })), [a]);
  const present = VIEWS.filter(([k]) => sections.some((s) => s.variant === k));
  const [view, setView] = useState<string | null>(null);
  const usual = present.find(([k]) => k !== "short")?.[0] || present[0]?.[0] || "long";
  // The words searched for, and how many are marked in each version.
  const hits = useMemo(() => hitPattern(searched), [searched]);
  const hitsByView = useMemo(() => {
    const by: Record<string, number> = {};
    if (hits) for (const s of sections) by[s.variant] = (by[s.variant] || 0) + searchHitsIn(s.content, hits);
    return by;
  }, [sections, hits]);
  // Opened at a section (an AI Mode source): in the version that section
  // belongs to. From a search: in the version its words are in, when the
  // usual one has none of them.
  const wanted = section ? sections.find((s) => String(s.id) === String(section))?.variant
    : hits && !hitsByView[usual] ? present.find(([k]) => hitsByView[k])?.[0] : undefined;
  const current = view && present.some(([k]) => k === view) ? view : wanted || usual;
  const shown: Section[] = useMemo(() => sections.filter((s) => s.variant === current), [sections, current]);
  const [read, setRead] = useState<boolean | null>(null);
  const isRead = read ?? !!a?.read;
  // Each row's key carries the article's id: a cross-reference opened over
  // this article draws rows of its own, which Listen must tell apart.
  const { rows, rowOf, rowIndex } = useMemo(() => {
    const rows: Row[] = [];
    const rowOf: Record<string, number> = {};
    const rowIndex: Record<string, number> = {};
    const prefix = `a${a?.id ?? ref}-`;
    const add = (key: string, text: string | null | undefined, sectionId: string) => {
      const pieces = markdownPiecesOf(text);
      pieces.forEach((piece, i) => {
        rowIndex[`${prefix}${key}-${i}`] = rows.length;
        rows.push({ key: `${prefix}${key}-${i}`, section: sectionId, text: piece, last: i === pieces.length - 1 });
      });
    };
    // The introduction, under the summary, as the website draws it (it is
    // read as part of `intro`).
    if ((a?.content || "").trim()) add("c", a?.content, INTRO);
    for (const s of shown) {
      rowOf[s.id] = rows.length;
      rowIndex[`${prefix}t${s.id}`] = rows.length;
      rows.push({ key: `${prefix}t${s.id}`, section: s.id, title: s.title, sub: !!s.parent_id });
      add(`s${s.id}`, s.content, s.id);
    }
    return { rows, rowOf, rowIndex };
  }, [shown, a?.content, a?.id, ref]);
  // Where the first marked word is: the summary at the top, or a piece of text.
  const summary = a?.summary;
  const firstHit = useMemo(() => {
    if (!hits) return -1;
    if (searchHitsIn(summary, hits) > 0) return 0;
    return rows.findIndex((r) => "text" in r && searchHitsIn(r.text, hits) > 0);
  }, [rows, hits, summary]);
  // Contents: the top sections with their sub-sections beneath, as the
  // website's list shows the article's shape; a tap scrolls to the section.
  const [contents, setContents] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const tries = useRef(0);
  const failedIndex = useRef(-1);
  const top = shown.filter((s) => !s.parent_id || !shown.some((p) => p.id === s.parent_id));
  const kidsOf = (id: string) => shown.filter((s) => s.parent_id === id);
  const goTo = useCallback((index: number) => list.current?.scrollToIndex({ index, animated: true, viewOffset: 8 }), []);
  // Where the list is scrolled to, for settle().
  const scrollY = useRef(0);
  const headerHeight = useRef(0);
  const listeningNow = useRef(false);
  const rowsNow = useRef(rows);
  useEffect(() => { rowsNow.current = rows; }, [rows]);
  const settling = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The row a jump (not Listen) is going to, until it lands or the reader scrolls.
  const jumping = useRef<number | null>(null);
  // The paragraph a change of width is putting back at the top.
  const holding = useRef<Place | null>(null);
  // A jump lands on its row. scrollToIndex aims by the rows' sizes as they
  // are known when it starts, and the rows drawn on the way change them, so
  // it can stop short or go past (by half a screen and more in the web
  // build). Once the scroll has settled the row is measured and the list
  // moved onto it, at most SETTLE_TRIES times; a row still not drawn is
  // jumped to again. The reader's own scroll ends it (onScrollBeginDrag).
  // A row not drawn yet has its own allowance (SETTLE_UNDRAWN): a far jump
  // spends several turns waiting for the rows on the way to be drawn, and
  // spent the measuring turns doing it, so it stopped short (see
  // onScrollToIndexFailed).
  const settle = useCallback(function settleOn(index: number, left = SETTLE_TRIES, undrawn = SETTLE_UNDRAWN) {
    if (settling.current) clearTimeout(settling.current);
    settling.current = setTimeout(() => {
      settling.current = null;
      const key = rowsNow.current[index]?.key;
      // The paragraph being kept at the top (below), or the row itself.
      const kept = holding.current?.index === index ? holding.current : null;
      const node = key ? (kept && anchor(kept.id)) || anchor(`${key}:row`) : null;
      const wrap = listWrap.current;
      if (!node || !wrap) {
        if (undrawn > 1) { goTo(index); settleOn(index, left, undrawn - 1); }
        return;
      }
      wrap.measureInWindow((_x, top) => node.measureInWindow((_x2, y, _w, h) => {
        // As far into the paragraph as it was: its height has changed with the width.
        const off = y - top - (kept ? (kept.off < 0 ? kept.off * h / kept.height : kept.off) : 8);
        // On its row: the jump is over.
        if (Math.abs(off) <= 4) { if (jumping.current === index) jumping.current = null; holding.current = null; return; }
        list.current?.scrollToOffset({ offset: Math.max(0, scrollY.current + off), animated: false });
        if (left > 1) settleOn(index, left - 1, undrawn);
      }));
    }, SETTLE_MS);
  }, [goTo]);
  const stopSettling = () => {
    if (settling.current) clearTimeout(settling.current);
    settling.current = null;
    jumping.current = null;
    holding.current = null;
  };
  useEffect(() => stopSettling, []);

  // A window that changes width (a folding iPhone opened or closed) wraps the
  // text anew, and the same offset is then another paragraph. So the
  // paragraph at the top is noted once a scroll has come to rest (a row holds
  // several: the blocks Listen anchors), and put back there when the width
  // changes. Nothing to do at the article's top, and Listen keeps the spoken
  // line in sight itself.
  const topRow = useRef<number | null>(null);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => { topRow.current = viewableItems[0]?.index ?? null; }, []);
  const place = useRef<Place | null>(null);
  const noting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notePlace = () => {
    if (noting.current) clearTimeout(noting.current);
    noting.current = setTimeout(() => {
      const wrap = listWrap.current;
      const first = topRow.current;
      if (!wrap || first == null || jumping.current != null) return;
      wrap.measureInWindow((_x, top) => {
        let found = false;
        for (let index = first; index < Math.min(first + 3, rowsNow.current.length); index++) {
          for (let b = 0; ; b++) {
            const id = `${rowsNow.current[index].key}:b${b}`;
            const node = anchor(id);
            if (!node) break;
            node.measureInWindow((_x2, y, _w, h) => {
              if (found || y + h <= top + 1) return;
              found = true;
              place.current = { index, id, off: y - top, height: h };
            });
          }
        }
      });
    }, 300);
  };
  useEffect(() => () => { if (noting.current) clearTimeout(noting.current); }, []);
  const widthWas = useRef(width);
  useEffect(() => {
    if (widthWas.current === width) return;
    widthWas.current = width;
    if (noting.current) clearTimeout(noting.current);
    const at = place.current;
    if (!at || scrollY.current <= headerHeight.current || listeningNow.current) return;
    tries.current = 0;
    jumping.current = at.index;
    holding.current = at;
    list.current?.scrollToIndex({ index: at.index, animated: false, viewOffset: 8 });
    settle(at.index);
  }, [width, settle]);

  // Listen (components/listen/useArticleListen).
  const listenRows: ListenRow[] = useMemo(() => rows.map((r) => ("title" in r
    ? { key: r.key, section: r.section, title: r.title } : { key: r.key, section: r.section, text: r.text })), [rows]);
  const listWrap = useRef<View>(null);
  const listen = useArticleListen({ article: a, sections: shown, rows: listenRows, rowIndex, list, listWrap, view: current, headerHeight });
  const listening = !!listen.engine && !!listen.state;
  useEffect(() => { listeningNow.current = listening; }, [listening]);
  const copy = listen.config?.copy;
  const measureList = () => listWrap.current?.measureInWindow((_x, y, _w, h) => listen.setListBox(y, h));

  const jump = (id: string) => {
    tap();
    setContents(false);
    // A jump from Contents is the reader's own move: Listen stops following.
    listen.onTouch();
    const index = rowOf[id];
    tries.current = 0;
    jumping.current = index ?? null;
    holding.current = null;
    if (index != null) setTimeout(() => { goTo(index); settle(index); }, 250);
  };

  // ...and scrolled to it once its rows are laid out; from a search, to the
  // first word marked (none needed when that is the summary at the top).
  const landed = useRef(false);
  const landing = section ? rowOf[String(section)] : firstHit > 0 ? firstHit : undefined;
  useEffect(() => {
    if (landing == null || landed.current) return;
    landed.current = true;
    tries.current = 0;
    jumping.current = landing;
    setTimeout(() => { goTo(landing); settle(landing); }, 300);
  }, [landing, goTo, settle]);

  const markRead = (value: boolean) => {
    if (!a) return;
    setRead(value);
    send("POST", `/articles/${a.id}/read?read=${value}`, {}).then(() => qc.invalidateQueries({ queryKey: ["articles-recent"] }));
    if (value) toast("Marked as read");
  };

  // The Listen button: at the end of the version switch's row, or on a line
  // of its own on a narrow screen or with one version. Hidden while listening.
  const listenButton = listen.canListen && !listening && copy ? (
    <Button kind="quiet" small icon="speaker" label={copy.button} accessibilityLabel={copy.button_hint}
      onPress={() => { listen.start(); }} testID="listen-start" />
  ) : null;
  const sideBySide = present.length > 1 && width >= 380;
  // Once the title and the button under it have scrolled away, the screen's
  // head has the button instead (a speaker, with the same words for a
  // screen reader), so Listen can start from the section being read.
  const [headerGone, setHeaderGone] = useState(false);
  const dockBottom = inPlan ? 8 : 8 + insets.bottom;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.card }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.headTitle} numberOfLines={1}>{a?.title || "Article"}</Text>
        {listenButton && headerGone ? (
          <Pressable onPress={() => { tap(); listen.start(); }} style={st.iconBtn} accessibilityRole="button"
            accessibilityLabel={copy?.button_hint} testID="listen-start-head">
            <Icon name="speaker" size={22} color={colors.primary} />
          </Pressable>
        ) : null}
        {a ? <SaveButton kind="articles" id={a.id} /> : null}
        {shown.length > 1 ? (
          <Pressable onPress={() => { tap(); setContents(true); }} style={st.contentsBtn} accessibilityRole="button" accessibilityLabel="Contents">
            <Icon name="menu" size={20} color={colors.primary} />
            <Text style={st.contentsText}>Contents</Text>
          </Pressable>
        ) : null}
      </View>
      <View ref={listWrap} style={{ flex: 1 }} onLayout={measureList} collapsable={false}>
        {q.isLoading && !a ? <Loading /> : !a ? <ErrorBox message={(q.error as Error)?.message || "Not found"} onRetry={() => q.refetch()} /> : (
          <FlatList
            ref={list}
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={({ item }) => ("title" in item
              ? <TitleRow rowKey={item.key} section={item.section} title={item.title} sub={item.sub} />
              : (
                <View ref={anchorRef(`${item.key}:row`)} collapsable={false} style={item.last ? { marginBottom: 6 } : undefined}>
                  <Markdown size={16.5} highlight={searched} section={item.section} row={item.key}>{item.text}</Markdown>
                </View>
              ))}
            contentContainerStyle={{ ...page, padding: gutter, paddingBottom: 50 + (listening ? listen.dockHeight + 24 : 0) }}
            initialNumToRender={6}
            maxToRenderPerBatch={6}
            windowSize={7}
            scrollEventThrottle={32}
            onViewableItemsChanged={onViewable}
            onScroll={(e) => {
              const y = e.nativeEvent.contentOffset.y;
              scrollY.current = y;
              listen.onScroll(y);
              notePlace();
              const gone = y > headerHeight.current - 20;
              if (gone !== headerGone) setHeaderGone(gone);
            }}
            // A finger on the list is the reader's own move: Listen stops
            // following until the lit text is back in sight (lib/listen/follow).
            onScrollBeginDrag={() => { stopSettling(); listen.onTouch(); }}
            onScrollEndDrag={listen.onScrollEnd}
            onMomentumScrollEnd={listen.onScrollEnd}
            // A section not drawn yet: near it by the rows' average height, then,
            // once the rows around it are drawn, onto it.
            // Counted per row: a run of failures for one row stops after 8,
            // and the next row asked for (Listen following the voice, another
            // jump) starts its own count.
            // For the row a jump is going to (Contents, a link to a section,
            // a search hit: `jumping`), each retry starts settle() again. A
            // jump to a far section (Contents > Event Prevention in Long QT,
            // 2026-11-28 walkthrough) fails several times while settle() is
            // already counting down on its own timer; it ran out before the
            // last retry landed, and the retry's animated scroll, aimed by row
            // sizes still guessed, stopped two sections short with nothing
            // left to measure and correct it. Listen's own jumps are left to
            // Listen, which places the spoken line itself. A drag ends both.
            onScrollToIndexFailed={({ index, averageItemLength }) => {
              if (failedIndex.current !== index) { failedIndex.current = index; tries.current = 0; }
              if (tries.current++ > 8) return;
              list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
              setTimeout(() => { goTo(index); if (jumping.current === index) settle(index); }, 300);
            }}
            ListHeaderComponent={(
              <View onLayout={(e) => { headerHeight.current = e.nativeEvent.layout.height; }}>
                {inPlan ? <PlanCrumbs p={inPlan} /> : a.category_breadcrumbs?.length ? <Text style={st.crumbs}>{a.category_breadcrumbs.map((b) => b.name).join(" › ")}</Text> : null}
                <View ref={anchorRef(`a${a.id}-h1:b0`)} collapsable={false}>
                  <SpokenText section={INTRO} nodeKey={`a${a.id}-h1`} text={a.title} style={st.h1} />
                </View>
                {/* The summary is prose, as the website draws it: its
                    cross-references are live links, like the body's. Drawn
                    through Markdown as a Listen row of its own, so the
                    read-along lights it and anchors its blocks
                    (`a<id>-lede:b<n>`) as it does the text below. */}
                {a.summary ? (
                  <View style={st.lede}>
                    <Markdown size={16.5} lede section={INTRO} row={`a${a.id}-lede`} highlight={searched}>{a.summary}</Markdown>
                  </View>
                ) : null}
                {sideBySide ? (
                  <View style={st.viewRow}>
                    <View style={{ flex: 1 }}><Segmented value={current} onChange={setView} options={present} /></View>
                    {listenButton}
                  </View>
                ) : (
                  <>
                    {present.length > 1 ? <View style={{ marginTop: 14, marginBottom: listenButton ? 10 : 14 }}><Segmented value={current} onChange={setView} options={present} /></View> : <View style={{ height: 12 }} />}
                    {listenButton ? <View style={st.listenAlone}>{listenButton}</View> : null}
                  </>
                )}
              </View>
            )}
            ListFooterComponent={inPlan ? null : (
              <Button kind={isRead ? "quiet" : "primary"} icon={isRead ? "tickFill" : "check"} label={isRead ? "Read" : "I've read this"}
                onPress={() => markRead(!isRead)} style={{ marginTop: 18 }} />
            )}
          />
        )}
        {listening && copy && listen.chip ? (
          <BackToReading label={copy.back_to_reading} bottom={dockBottom + listen.dockHeight + 12} onPress={listen.backToReading} />
        ) : null}
        {listening && copy && listen.state && listen.engine ? (
          <ListenDock
            state={listen.state}
            title={listen.order[listen.state.at.section]?.title || ""}
            sections={listen.order.length}
            copy={copy}
            speeds={listen.config?.speeds || []}
            bottom={dockBottom}
            onHeight={listen.setDockHeight}
            actions={{
              toggle: listen.engine.toggle,
              previous: listen.engine.previous,
              next: listen.engine.next,
              skip: listen.engine.skip,
              preview: listen.engine.preview,
              commit: listen.engine.commit,
              retry: listen.engine.retry,
              changeSpeed: listen.engine.changeSpeed,
              setMuted: listen.engine.setMuted,
              close: listen.stop,
            }}
          />
        ) : null}
      </View>
      {/* Read inside a plan, the way on stays at the foot of the screen, as the website's bar. */}
      {inPlan ? <PlanReadingFoot p={inPlan} /> : null}
      <Sheet open={contents} title={a?.title || "Contents"} onClose={() => setContents(false)} tall>
        <ScrollView contentContainerStyle={{ paddingVertical: 8, paddingBottom: 24 }}>
          {top.map((s) => (
            <View key={s.id}>
              <Pressable onPress={() => jump(s.id)} style={({ pressed }) => [st.tocRow, pressed && { backgroundColor: colors.bg }]} accessibilityRole="button">
                <Text style={st.tocTop}>{s.title}</Text>
              </Pressable>
              {kidsOf(s.id).map((k) => (
                <Pressable key={k.id} onPress={() => jump(k.id)} style={({ pressed }) => [st.tocRow, st.tocSub, pressed && { backgroundColor: colors.bg }]} accessibilityRole="button">
                  <Text style={st.tocKid}>{k.title}</Text>
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
      </Sheet>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  headTitle: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
  contentsBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, marginRight: 4 },
  contentsText: { color: colors.primary, fontWeight: "700", fontSize: 14.5 },
  tocRow: { paddingVertical: 12, paddingHorizontal: 18 },
  tocSub: { paddingLeft: 36, paddingVertical: 9 },
  tocTop: { color: colors.text, fontSize: 16, fontWeight: "700" },
  tocKid: { color: colors.muted, fontSize: 15 },
  crumbs: { color: colors.muted, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  h1: { color: colors.text, fontSize: 28, fontWeight: "800", letterSpacing: -0.5, lineHeight: 33 },
  lede: { marginTop: 8 },
  h2Box: { marginTop: 14, marginBottom: 6 },
  h3Box: { marginTop: 10, marginBottom: 4 },
  h2: { color: colors.text, fontSize: 21, fontWeight: "800" },
  h3: { color: colors.text, fontSize: 18, fontWeight: "700" },
  // The section being read: a 3 pt bar beside its title (the website's
  // `.is-listening`), drawn in the gutter so nothing moves.
  titleBar: { marginLeft: -12, paddingLeft: 9, borderLeftWidth: 3, borderLeftColor: "transparent" },
  titleBarOn: { borderLeftColor: colors.primary },
  viewRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 14 },
  listenAlone: { alignSelf: "flex-start", marginBottom: 14 },
}));
