// PedsHub's text (stems, explanations, articles) is Markdown. Pictures come
// from /uploads and need the sign-in token, so they go through AuthImage,
// which opens the figure viewer when tapped; [[slug]] / [[Label|slug]]
// cross-references open the article in the app. Given the words a search
// was for, it marks them where they land, as the website does.
//
// An article's text (given `section` and `row`) is drawn for Listen's
// read-along too: from the AST lib/listen/pageText builds once per text,
// with keys that never change, so the library puts nothing up again from
// nothing when it draws again; each run of text is a SpokenText, which
// lights its own part of what is being read; a picture, a widget or a table
// is outlined while it is being read, and a table's row and cell tinted.
//
// Its words are selectable a block at a time (a paragraph, a heading, a list
// item's text): the phone's own long press, handles and Copy
// (components/ReadingText: the app's native text view). Every run of text
// inside a block is a ReadingText too (or a component that reads as runs:
// Listen's SpokenText, a citation's CiteChip), and a link is a tappable run
// of the line rather than a box in it, so it opens inside a selectable block
// and VoiceOver and TalkBack find it as a link. Pictures, figures, widgets
// and tables are drawn as before, outside the blocks.
// A block carries its text style (lib/reading blockTextStyle), so every run
// in it, even one the library draws bare (a line break, a highlight's icon),
// has a font size.
import { memo, useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Linking, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import MarkdownView from "@ronradtke/react-native-markdown-display";
import { router } from "expo-router";

import { learnArticleTitles, linkify, onTitles, titlesNow } from "@/lib/crossRefs";
import { HIGHLIGHT_BY_KEY, highlightsIn, KEY_POINT } from "@/lib/highlights";
import { anchorRef } from "@/lib/listen/anchors";
import { follow } from "@/lib/listen/follow";
import { reduceMotion } from "@/lib/listen/motion";
import { astFor } from "@/lib/listen/pageText";
import * as paint from "@/lib/listen/paint";
import { cellScrollLeft } from "@/lib/listen/readAlongTable";
import { markdownParser as parser } from "@/lib/markdownParser";
import { markdownPieces } from "@/lib/markdownPieces";
import { blockTextStyle, inHeading } from "@/lib/reading";
import { cellAlign, cellPlainText, cellRuns, estimateColumnWidths, tableRows, type CellRun, type MDNode } from "@/lib/markdownTable";
import { countHits, hitPattern } from "@/lib/searchHit";
import { makeStyles, palettes, useColors, useScheme, type Palette, type Scheme } from "@/lib/theme";
import { CITE_SCHEME, CiteChip } from "./AiCite";
import { FadeIn } from "./FadeIn";
import { AuthImage } from "./Figure";
import { markHits, SpokenText, useMarks } from "./listen/SpokenText";
import { ReadingText } from "./ReadingText";
import { widgetFor, widgetNameFor } from "./widgets";

export { learnArticleTitles, linkify, markHits };

function openLink(url: string): boolean {
  if (url.startsWith("pedshub-article:")) {
    const ref = decodeURIComponent(url.slice("pedshub-article:".length));
    router.push({ pathname: "/article/[ref]", params: { ref } });
    return false;
  }
  if (/^\/articles\/s\/[^/]+/.test(url)) {
    router.push({ pathname: "/article/[ref]", params: { ref: url.split("/")[3] } });
    return false;
  }
  if (/^https?:\/\//.test(url)) {
    Linking.openURL(url).catch(() => {});
    return false;
  }
  return false;
}

/** An article's text in pieces of whole blocks, drawn as each comes on screen. */
export const markdownPiecesOf = (text: string | null | undefined) => markdownPieces(text, parser);

/** How many of a search's words (lib/searchHit) Markdown marks in a text. */
export const searchHitsIn = (text: string | null | undefined, hits: RegExp | null) =>
  hits ? countHits(parser.parse(linkify(text || ""), {}), hits) : 0;

// One set of styles for each text size in each scheme.
const stylesBySize = new Map<string, ReturnType<typeof markdownStyles>>();

/** A text, drawn again only when it changes. The library keeps a drawing
 * while its props are the same, and each time it does draw it gives every
 * part a new key, so the whole text is put up again from nothing: a picture
 * dropped, fetched again and held in a placeholder box until it loads. So
 * the rules are made once, not on every call, and a screen drawn again (the
 * app's refresh, a sheet opening) leaves its texts alone; with new rules each
 * time, an open article flashed twice a minute.
 *
 * `section` and `row`: an article's text, which Listen reads aloud. It is
 * then drawn from lib/listen/pageText's AST (made once per text, its keys
 * the same every time, so a redraw never puts a picture up again), with the
 * read-along's runs, outlines and anchors. */
export const Markdown = memo(function Markdown({ children, size = 16, attemptId, highlight, section, row, cite, lede = false, live = false, selectable = true }: {
  children?: string | null; size?: number; attemptId?: number | null;
  /** The words take the phone's selection (on); off where the text sits in
   * something pressed, whose press a text view would take (a flashcard's
   * face, tapped to turn it over). */
  selectable?: boolean;
  /** An article's summary at its head: the lede's muted ink, and no space
   * under its last paragraph (the screen spaces it). */
  lede?: boolean;
  /** AI Mode: a link to `pedshub-cite:N` is drawn as source N's citation
   * mark (components/AiCite), and a tap on it calls this with N. Keep it the
   * same function from one drawing to the next (useCallback): a new one
   * makes new rules, and the whole text is put up again. */
  cite?: (n: number) => void;
  /** The words a search was for, to mark (lib/searchHit). */
  highlight?: string | null;
  /** Listen: the section this text belongs to (lib/listen/plan's ids). */
  section?: string;
  /** Listen: this text's row of the article screen, which names its parts. */
  row?: string;
  /** AI Mode: the growing block of an answer being written (ai.tsx). Its
   * root and tables keep their keys from one drawing to the next (the
   * library gives every part a new key each time, which would put a table
   * up again whole), so a table keeps its rows and a new row fades in. */
  live?: boolean;
}) {
  // A change of the phone's scheme makes new styles and rules, so the text
  // is drawn again in the new colours (once, at the switch).
  const scheme = useScheme();
  const hit = useMarks().hit;
  const styleKey = `${scheme}:${size}${lede ? ":lede" : ""}`;
  let styles = stylesBySize.get(styleKey);
  if (!styles) stylesBySize.set(styleKey, (styles = markdownStyles(size, palettes[scheme], lede)));
  const hits = useMemo(() => hitPattern(highlight), [highlight]);
  const rules = useMemo(() => markdownRules(size, attemptId, hits, scheme, hit, section && row ? { section, row } : null, cite, live, selectable),
    [size, attemptId, hits, scheme, hit, section, row, cite, live, selectable]);
  // Drawn again when the library list brings a cross-reference's title.
  const titles = useSyncExternalStore(onTitles, titlesNow, titlesNow);
  // The AST is made again only when the text (or a title it names) changes.
  const ast = useMemo(() => (section && row ? astFor(row, children, titles) : null), [children, section, row, titles]);
  return (
    // `textcomponent`: the library's own runs (bold, italic, code, breaks)
    // are ReadingText, so they stay runs of their block's text view.
    <MarkdownView style={styles} colorScheme={scheme} markdownit={parser} onLinkPress={openLink} rules={rules} textcomponent={ReadingText}>
      {ast || linkify(children || "")}
    </MarkdownView>
  );
});

type Listen = { section: string; row: string } | null;

/** A selectable block's box: the whole width of the row it sits in. */
const FILL = { width: "100%" } as const;

const insideOf = (parents: any[] | undefined, ...types: string[]) => (parents || []).some((p) => types.includes(p?.type));

/**
 * The ink of the key point a run of text sits in: the text rule sets the
 * body colour on every run, which would cover the mark's own ink (dark ink
 * on the yellow highlighter, light on a dark theme's named marks).
 */
function markInk(parents: any[] | undefined, scheme: Scheme): { color: string } | null {
  const mark = (parents || []).find((p) => p?.type === "mark");
  if (!mark) return null;
  return { color: HIGHLIGHT_BY_KEY[mark.sourceMeta?.kind || ""]?.[scheme].fg ?? KEY_POINT.fg };
}

/** A picture, a widget or a table being read: outlined and tinted over it,
 * without moving anything (the website's [data-listen-current]). */
function ListenOutline({ section, nodeKey, children }: { section: string; nodeKey: string; children: ReactNode }) {
  const outline = useOutlineStyles();
  const sub = useCallback((fn: () => void) => paint.subscribe(section, fn), [section]);
  const lit = useSyncExternalStore(sub, () => paint.elementLit(section, nodeKey), () => false);
  // The whole width, as what it wraps had: a picture sits in a paragraph's
  // row, where a box with no width of its own would shrink to nothing and
  // take the picture's 100% with it.
  // The tint under what is outlined (the website's background-color, which
  // a picture's own transparent parts show through), the edge over it.
  return (
    <View style={outline.wrap}>
      {lit ? <View pointerEvents="none" style={[outline.box, outline.tint]} /> : null}
      {children}
      {lit ? <View pointerEvents="none" style={[outline.box, outline.edge]} testID="listen-outline" /> : null}
    </View>
  );
}

const useOutlineStyles = makeStyles((colors) => StyleSheet.create({
  wrap: { width: "100%" },
  box: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 6 },
  tint: { backgroundColor: colors.listenFigure },
  edge: { borderWidth: 3, borderColor: colors.listenFigureEdge },
}));

/** How the app draws what the library would draw its own way: key points,
 * pictures and widgets, tables, and a search's words; for an article's text
 * under Listen, its runs, anchors and outlines too. Made once for each text
 * size (and row). */
function markdownRules(size: number, attemptId: number | null | undefined, hits: RegExp | null, scheme: Scheme,
  hit: ReturnType<typeof useMarks>["hit"], listen: Listen = null, cite?: (n: number) => void, live = false, selectable = true) {
  const colors = palettes[scheme];
  const wrap = (node: any, element: ReactNode) => (listen
    ? <ListenOutline key={node.key} section={listen.section} nodeKey={node.key}>{element}</ListenOutline>
    : element);
  return {
    // A block of words (a paragraph's, a heading's, a list item's): the unit
    // the phone selects in, the text view on the iPhone. Its style is the
    // text style of where it sits (the body's size, a heading's): on the
    // iPhone a run with no size of its own takes the block's, and without
    // one reached the text view at size 0 (lib/reading blockTextStyle).
    // A selectable block is the whole width of its line (FILL): the library
    // lays a paragraph and a heading out as a row, and the native text view
    // has no width of its own there (it takes its parent's), so without it a
    // paragraph was drawn zero wide on both phones (EAS walkthrough,
    // 2026-12-04).
    // A heading's block has the header role: on a phone the text view's own
    // heading trait (the library's heading View has no role at all).
    textgroup: (node: any, children: any, parent: any, styles: any) => (
      <ReadingText key={node.key} selectable={selectable} accessibilityRole={inHeading(parent) ? "header" : undefined}
        style={[blockTextStyle(parent, styles), styles.textgroup, selectable && FILL]}>{children}</ReadingText>
    ),
    // A link: a run of its line that opens it (its address to openLink), so
    // it wraps with the words and opens inside a selectable block, where a
    // pressable box in the line can't be tapped on the iPhone. In AI Mode a
    // link to `pedshub-cite:N` is source N's citation mark.
    link: (node: any, children: any, _parent: any, styles: any, onLinkPress?: any) => {
      const href = String(node.attributes?.href || "");
      if (cite && href.startsWith(CITE_SCHEME)) {
        const n = Number(href.slice(CITE_SCHEME.length));
        if (Number.isInteger(n) && n > 0) return <CiteChip key={node.key} n={n} size={size} onPress={cite} />;
      }
      return (
        <ReadingText key={node.key} accessibilityRole="link" style={styles.link}
          onPress={() => { if (typeof onLinkPress !== "function" || onLinkPress(href)) Linking.openURL(href).catch(() => {}); }}>
          {children}
        </ReadingText>
      );
    },
    // Only text is marked, as on the website: a code span, a picture's
    // address or caption and a link's address are left as they are.
    // Otherwise the library's own text rule, with a key point's ink.
    ...(!listen ? {
      text: (node: any, _kids: any, parent: any, styles: any, inherited: any) => (
        <ReadingText key={node.key} style={[inherited, styles.text, markInk(parent, scheme)]}>{hits ? markHits(node.content, hits, hit) : node.content}</ReadingText>
      ),
    } : {}),
    // An answer being written: the same View, under a key that never changes,
    // so its children keyed by place (a table, below) are kept.
    ...(live && !listen ? {
      body: (_node: any, children: any, _parent: any, styles: any) => <View key="live-body" style={styles._VIEW_SAFE_body}>{children}</View>,
    } : {}),
    ...(listen ? {
      // The same View the library draws, under a key that never changes,
      // each top-level block in an anchor that following measures.
      body: (_node: any, children: any, _parent: any, styles: any) => (
        <View key="body" style={styles._VIEW_SAFE_body}>
          {(Array.isArray(children) ? children : [children]).map((child: any, i: number) => (
            <View key={child?.key ?? i} ref={anchorRef(`${listen.row}:b${i}`)} collapsable={false}>{child}</View>
          ))}
        </View>
      ),
      text: (node: any, _kids: any, parent: any, styles: any, inherited: any) => (
        <SpokenText key={node.key} section={listen.section} nodeKey={node.key} text={node.content} style={[inherited, styles.text, markInk(parent, scheme)]}
          hits={hits} tappable={!insideOf(parent, "link", "blocklink")} inMark={insideOf(parent, "mark")} />
      ),
      code_inline: (node: any, _kids: any, parent: any, styles: any, inherited: any) => (
        <SpokenText key={node.key} section={listen.section} nodeKey={node.key} text={node.content} style={[inherited, styles.code_inline]}
          tappable={!insideOf(parent, "link", "blocklink")} inMark={insideOf(parent, "mark")} />
      ),
    } : {}),
    // A key point, or a named highlight with its icon.
    mark: (node: any, kids: any) => {
      const h = HIGHLIGHT_BY_KEY[node.sourceMeta?.kind || ""];
      const look = h?.[scheme];
      return (
        <ReadingText key={node.key} style={look ? { backgroundColor: look.bg, color: look.fg, fontWeight: "600" } : { backgroundColor: KEY_POINT.bg, color: KEY_POINT.fg }}>
          {h ? `${h.icon} ` : null}{kids}
        </ReadingText>
      );
    },
    image: (node: any) => {
      const src = node.attributes?.src;
      const caption = (node.attributes?.alt || "").trim();
      // `![caption](/widgets/area-function)`: an interactive figure,
      // placed the way a picture is placed (see ./widgets). A widget
      // name not yet built natively shows its caption alone — never a
      // grey box, never a request to /uploads/widgets/<name>, which
      // does not exist. Under Listen each is outlined while it is read.
      if (widgetNameFor(src)) {
        const Widget = widgetFor(src);
        if (!Widget) return caption ? wrap(node, <Text key={node.key} style={{ color: colors.muted, fontSize: size - 2.5, lineHeight: (size - 2.5) * 1.45, marginVertical: 6 }}>{caption}</Text>) : null;
        return wrap(node, (
          <View key={node.key} style={{ width: "100%", marginVertical: 6 }}>
            <Widget caption={caption} />
          </View>
        ));
      }
      return wrap(node, (
        <View key={node.key} style={{ width: "100%", marginVertical: 6 }}>
          <AuthImage path={src} attemptId={attemptId} alt={node.attributes?.alt} />
          {node.attributes?.alt ? <Text style={{ color: colors.muted, fontSize: size - 2.5, lineHeight: (size - 2.5) * 1.45 }}>{node.attributes.alt}</Text> : null}
        </View>
      ));
    },
    // The fix Clinical Tools' chat table already has (lib/markdownTable.ts):
    // one horizontal-scroll wrapper per table, natural column widths. The
    // default table/tr/th/td rules can't get there through the `style`
    // prop (it only overrides style keys, never removes the library's
    // flex:1 columns — see lib/markdownTable.ts), so this replaces them
    // outright, walking the raw AST itself rather than the
    // already-rendered, already-broken children the library would
    // otherwise hand this function.
    table: (node: any) => {
      const { header, body } = tableRows(node as MDNode);
      const grid = [header, ...body].map((row) => row.map(cellPlainText));
      // estimateColumnWidths' default char width is calibrated for a
      // 12px cell font (see lib/markdownTable.ts); this table's own
      // cell font (tableStyles, below) scales with the article's own
      // text size, so the estimate scales with it too.
      const widths = estimateColumnWidths(grid, { charPx: (size - 1) * 0.55 });
      const aligns = header.map(cellAlign);
      const t = tableStylesFor(size, scheme);
      // Under Listen: the table's section and key, for its rows and cells
      // to light up, and for following to keep the cell being said in sight.
      const at: TableAt = listen ? { section: listen.section, table: node.key } : null;
      const drawn = (
        <View style={t.table}>
          <TableRow at={at} r={0} style={[t.row, t.headRow]}>
            {header.map((cell, i) => (
              <TableCell key={i} node={cell} width={widths[i]} align={aligns[i]} header size={size} attemptId={attemptId} hits={hits} at={at} r={0} c={i} />
            ))}
          </TableRow>
          {body.map((row, r) => {
            const cells = row.map((cell, i) => (
              <TableCell key={i} node={cell} width={widths[i]} align={aligns[i]} size={size} attemptId={attemptId} hits={hits} at={at} r={r + 1} c={i} />
            ));
            // An answer being written: a row new on the screen fades in.
            if (live && !at) return <FadeIn key={r} fade style={[t.row, r === body.length - 1 && t.lastRow]}>{cells}</FadeIn>;
            return <TableRow key={r} at={at} r={r + 1} style={[t.row, r === body.length - 1 && t.lastRow]}>{cells}</TableRow>;
          })}
        </View>
      );
      if (!at) {
        return (
          <ScrollView key={live ? `live-table-${node.index}` : node.key} horizontal showsHorizontalScrollIndicator={false} style={t.scroll}>
            {drawn}
          </ScrollView>
        );
      }
      return (
        <ListenOutline key={node.key} section={at.section} nodeKey={at.table}>
          <ListenTableScroll at={at} widths={widths} style={t.scroll}>{drawn}</ListenTableScroll>
        </ListenOutline>
      );
    },
    // Each one's own content is built straight from `table` above; the
    // library would otherwise still render its own (flex:1, equal-width)
    // version of all of these, unused — this just skips that work.
    thead: () => null,
    tbody: () => null,
    tr: () => null,
    th: () => null,
    td: () => null,
  };
}

type TableAt = { section: string; table: string } | null;

/** A wide table's own sideways scroll; under Listen it keeps the cell being
 * said in its box while following (the website's cellScrollLeft, 12 pt in
 * from the edge). */
function ListenTableScroll({ at, widths, style, children }: { at: NonNullable<TableAt>; widths: number[]; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const scroller = useRef<ScrollView>(null);
  const x = useRef(0);
  const box = useRef(0);
  const sub = useCallback((fn: () => void) => paint.subscribe(at.section, fn), [at.section]);
  const column = useSyncExternalStore(sub, () => {
    const target = paint.litSection() === at.section ? paint.target() : null;
    return target?.table?.key === at.table ? target.table.col : -1;
  }, () => -1);
  useEffect(() => {
    if (column < 0 || box.current <= 0 || !follow.following()) return;
    const left = widths.slice(0, column).reduce((a, b) => a + b, 0);
    const width = widths[column] || 0;
    const next = cellScrollLeft({ left: 0, right: box.current, width: box.current },
      { left: left - x.current, right: left + width - x.current, width }, x.current);
    if (next != null) scroller.current?.scrollTo({ x: next, animated: !reduceMotion() });
  }, [column, widths]);
  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} style={style} scrollEventThrottle={64}
      onScroll={(e) => { x.current = e.nativeEvent.contentOffset.x; }} onLayout={(e) => { box.current = e.nativeEvent.layout.width; }}
      testID="listen-table-scroll">
      {children}
    </ScrollView>
  );
}

const noSubscription = () => () => {};

/** A table's row, tinted while it is the row being read. */
function TableRow({ at, r, style, children }: { at: TableAt; r: number; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const colors = useColors();
  const section = at?.section || "";
  const sub = useCallback((fn: () => void) => paint.subscribe(section, fn), [section]);
  const lit = useSyncExternalStore(at ? sub : noSubscription, () => (at ? paint.rowLit(section, at.table, r) : false), () => false);
  return <View style={[style, lit && { backgroundColor: colors.listenFigure }]} testID={lit ? "listen-row" : undefined}>{children}</View>;
}

function TableCell({ node, width, align, header, size, attemptId, hits, at, r = 0, c = 0 }: {
  node: MDNode; width: number; align: "left" | "center" | "right"; header?: boolean; size: number; attemptId?: number | null; hits: RegExp | null;
  /** Listen: the table's section and key, and this cell's [row, column] (row 0 the header). */
  at?: TableAt; r?: number; c?: number;
}) {
  const scheme = useScheme();
  const colors = palettes[scheme];
  const marks = useMarks();
  const t = tableStylesFor(size, scheme);
  const runs = cellRuns(node);
  const section = at?.section || "";
  const sub = useCallback((fn: () => void) => paint.subscribe(section, fn), [section]);
  // "", "row", "cell" or "cell:ws-we" (lib/listen/paint cellLit).
  const lit = useSyncExternalStore(at ? sub : noSubscription, () => (at ? paint.cellLit(section, at.table, r, c) : ""), () => "");
  const tappable = useSyncExternalStore(at ? sub : noSubscription, () => (at ? paint.listening() : false), () => false);
  const said = lit.startsWith("cell");
  const word = lit.startsWith("cell:") ? lit.slice(5).split("-").map(Number) : null;
  // An image run (lib/markdownTable.ts's cellRuns, the "image" case) can't
  // sit inside the cell's shared Text below — a <Text> can only host text
  // and other Text — so it renders as its own child of the cell instead.
  const imageRuns = runs.filter((run) => run.image);
  // Where each run starts in the cell's text (lib/listen/pageText cellText),
  // for the word being said.
  const starts: number[] = [];
  runs.reduce((at2, run) => { starts.push(at2); return run.image ? at2 : at2 + run.text.length; }, 0);
  const content = (run: CellRun, i: number) => {
    const start = starts[i];
    if (!word || word[1] <= start || word[0] >= start + run.text.length) return run.code ? run.text : markHits(run.text, hits, marks.hit);
    const a = Math.max(0, word[0] - start);
    const b = Math.min(run.text.length, word[1] - start);
    return [
      run.text.slice(0, a),
      <Text key="w" style={marks.word} testID="listen-word">{run.text.slice(a, b)}</Text>,
      run.text.slice(b),
    ];
  };
  const cell = (
    <View style={[t.cell, { width }, said && { backgroundColor: colors.listenSentence }]} testID={said ? "listen-cell" : undefined}>
      <Text style={[header ? t.headText : t.cellText, { textAlign: align }]}
        onPress={at && tappable ? () => { paint.tapCell(section, at.table, r, c); } : undefined} suppressHighlighting>
        {runs.map((run: CellRun, i: number) => {
          if (run.image) return null;
          if (run.highlight !== undefined) {
            const look = HIGHLIGHT_BY_KEY[run.highlight]?.[scheme];
            return (
              <Text key={i} style={[run.bold && t.bold, run.italic && t.italic, run.code && t.code, run.strike && t.strike,
                look ? { backgroundColor: look.bg, color: look.fg, fontWeight: "600" } : { backgroundColor: KEY_POINT.bg, color: KEY_POINT.fg }]}>
                {content(run, i)}
              </Text>
            );
          }
          return (
            <Text key={i} style={[run.bold && t.bold, run.italic && t.italic, run.code && t.code, run.strike && t.strike]}>
              {content(run, i)}
            </Text>
          );
        })}
      </Text>
      {imageRuns.map((run, i) => {
        // A widget placeholder (![caption](/widgets/name)) must never be
        // requested as a picture — widgets/widgetPath.ts's own comment: no
        // native build of it is not a reason to ask the server for
        // /uploads/widgets/<name>, which does not exist. A cell has no room
        // for the interactive widget itself, so its caption stands in.
        const widget = widgetNameFor(run.image!.uri);
        if (widget) return run.image!.alt ? <Text key={`img-${i}`} style={t.widgetCaption}>{run.image!.alt}</Text> : null;
        return (
          <View key={`img-${i}`} style={{ marginTop: 4 }}>
            <AuthImage path={run.image!.uri} attemptId={attemptId} alt={run.image!.alt} maxWidth={Math.max(width - 16, 40)} />
          </View>
        );
      })}
    </View>
  );
  return cell;
}

// A table's cell font scales with the article's own text size, but a little
// smaller than the prose around it, same ratio as the website's own tables
// (RichText.css, AiModePage.css).
function tableStyles(size: number, colors: Palette) {
  const cell = size - 1;
  return StyleSheet.create({
    scroll: { marginVertical: 10 },
    table: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: "hidden" },
    row: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border },
    headRow: { backgroundColor: colors.faint },
    lastRow: { borderBottomWidth: 0 },
    cell: { padding: 8 },
    cellText: { color: colors.text, fontSize: cell, lineHeight: cell * 1.4 },
    headText: { color: colors.text, fontSize: cell, fontWeight: "700", lineHeight: cell * 1.4 },
    bold: { fontWeight: "700" },
    italic: { fontStyle: "italic" },
    code: { backgroundColor: colors.fill, borderRadius: 4, fontFamily: "monospace" },
    strike: { textDecorationLine: "line-through" },
    widgetCaption: { color: colors.muted, fontSize: Math.max(cell - 3, 10) },
  });
}

// One set of table styles per text size and scheme, alongside markdownStyles'
// own cache (stylesBySize, above) — used from both the `table` rule and TableCell.
const tableStylesBySize = new Map<string, ReturnType<typeof tableStyles>>();
function tableStylesFor(size: number, scheme: Scheme) {
  let t = tableStylesBySize.get(`${scheme}:${size}`);
  if (!t) tableStylesBySize.set(`${scheme}:${size}`, (t = tableStyles(size, palettes[scheme])));
  return t;
}

/** The key to the coloured highlights a card uses, and only those. */
export function HighlightLegend({ texts }: { texts: (string | null | undefined)[] }) {
  const scheme = useScheme();
  const colors = palettes[scheme];
  const used = highlightsIn(...texts);
  if (!used.length) return null;
  return (
    <View style={{ gap: 6, marginTop: 10 }} accessibilityLabel="Colour key">
      {used.map((h) => (
        <View key={h.key} style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ backgroundColor: h[scheme].bg, color: h[scheme].fg, fontWeight: "700", fontSize: 13, paddingHorizontal: 5, borderRadius: 3, overflow: "hidden" }}>{h.icon} {h.label}</Text>
          <Text style={{ color: colors.muted, fontSize: 13, flexShrink: 1 }}>{h.meaning}</Text>
        </View>
      ))}
    </View>
  );
}

function markdownStyles(size: number, colors: Palette, lede = false) {
  return StyleSheet.create({
    body: { color: lede ? colors.muted : colors.text, fontSize: size, lineHeight: size * 1.55 },
    paragraph: { marginTop: 0, marginBottom: lede ? 0 : 12 },
    heading1: { fontSize: size + 9, fontWeight: "800", color: colors.text, marginTop: 10, marginBottom: 10, lineHeight: (size + 9) * 1.2 },
    heading2: { fontSize: size + 5, fontWeight: "800", color: colors.text, marginTop: 18, marginBottom: 8, lineHeight: (size + 5) * 1.25 },
    heading3: { fontSize: size + 2, fontWeight: "700", color: colors.text, marginTop: 14, marginBottom: 6 },
    strong: { fontWeight: "700" },
    em: { fontStyle: "italic" },
    link: { color: colors.primary, textDecorationLine: "none", fontWeight: "600" },
    bullet_list: { marginBottom: 10 },
    ordered_list: { marginBottom: 10 },
    list_item: { marginBottom: 4 },
    blockquote: { backgroundColor: colors.explBg, borderLeftColor: colors.explBd, borderLeftWidth: 4, paddingHorizontal: 12, paddingVertical: 6, marginVertical: 8, borderRadius: 6 },
    code_inline: { backgroundColor: colors.fill, borderRadius: 4, paddingHorizontal: 4, fontSize: size - 2 },
    // table/thead/th/td/tr: not styled here — the `table` rule above builds
    // the grid itself (tableStyles), bypassing the library's own rendering
    // of them entirely.
    hr: { backgroundColor: colors.border, height: 1, marginVertical: 14 },
  });
}
