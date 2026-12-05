// Words a reader may select part of: the phone's own long press, the
// selection handles, and the system menu (Copy, Look Up, Translate, Share).
//
// On the phones a selectable block is the app's own native text view
// (modules/rich-text: a UITextView on the iPhone, a TextView on Android,
// shared with danitex's apps), for what React Native's Text and the library
// used before it (Bluesky's text view) could not do together:
// - select part of a paragraph on the iPhone (Text there is drawn like a
//   UILabel: Copy of the whole block, no handles);
// - give every run an explicit font size (Bluesky's view drew a run that
//   had none at size 0, invisibly);
// - let VoiceOver and TalkBack find and open the links and citation marks
//   in a paragraph as the system's own links, with nothing added for screen
//   readers (Bluesky's view had no accessibility of its own).
// The browser build draws React Native's Text, whose words it selects.
//
// The rules for a caller:
// - The block is `<ReadingText selectable>`; every run nested in it (bold, a
//   link, a key point, a search's mark, Listen's lit word, a citation) is a
//   `<ReadingText>` (or a Text) with a style and, when tappable, an onPress.
//   On the phones the block reads them as the paragraph's runs (runsOf);
//   they are never drawn as views of their own, so a box in the line (a
//   Pressable, an icon view) has no place in a block and throws.
// - A run that is a component with hooks of its own (Listen's SpokenText,
//   AI Mode's citation chip) says how it reads as runs through a static
//   `asRuns` (RunMaker): the block calls it with the scheme's colours, and
//   a run that depends on Listen's read-along names the node it reads, so
//   the block is drawn again when that node's light changes.
// - The block is the unit of selection: a selection can't run from one
//   paragraph into the next (each is its own text view). The whole text of
//   a long answer or explanation is the Copy button's (components/CopyText).
// - Its width is its parent's, as a paragraph in a column; in a box that
//   shrinks to its words (a chat bubble) the block is `fit`.
// - A heading (accessibilityRole "header") is a heading to VoiceOver and
//   TalkBack: the text view's own heading trait, so a reader can move from
//   heading to heading. No other accessibility prop of a block reaches the
//   text view: its links are the system's.
// - Labels, buttons and list rows never use `selectable`: a long press there
//   is a press, and a text view would take the touch from its button. A
//   card's words are never selectable either (review.tsx: Markdown's
//   `selectable={false}`): they are plain Text.
import { Children, isValidElement, useCallback, useMemo, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { Platform, StyleSheet, Text as RNText, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";

import { RichTextView, type ParagraphStyle, type TextRun } from "../../modules/rich-text";
import * as paint from "@/lib/listen/paint";
import { readingRole, splitStyle } from "@/lib/reading";
import { useColors, useScheme, type Palette, type Scheme } from "@/lib/theme";

/** What a run component's `asRuns` is given. */
export type RunEnv = {
  colors: Palette;
  scheme: Scheme;
  /** Names a Listen node the runs were read from, so the block follows its light. */
  listensTo: (section: string, nodeKey: string) => void;
};

/** A run component that reads as runs inside a block: its `asRuns` gives
 * the plain ReadingText (and string) tree it would draw, with no hooks. */
export type RunMaker<P> = { asRuns: (props: P, env: RunEnv) => ReactNode };

/** A run's style from a React Native text style: the keys the text view
 * draws. The family is the system's, or monospaced for code (the app has
 * no fonts of its own). */
export function runStyle(style: StyleProp<TextStyle>): Omit<TextRun, "text"> {
  const s = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const deco = s.textDecorationLine ?? "";
  const out: Omit<TextRun, "text"> = {};
  if (s.fontSize !== undefined) out.fontSize = s.fontSize;
  if (s.fontWeight !== undefined) out.fontWeight = s.fontWeight;
  if (s.fontStyle !== undefined) out.fontStyle = s.fontStyle;
  if (s.fontFamily && /mono|menlo|courier/i.test(s.fontFamily)) out.monospace = true;
  if (s.color !== undefined) out.color = s.color;
  // "transparent" is no background, as a run without one.
  if (s.backgroundColor !== undefined && s.backgroundColor !== "transparent") out.backgroundColor = s.backgroundColor;
  if (deco.includes("underline")) out.underline = true;
  if (deco.includes("line-through")) out.strike = true;
  if (s.letterSpacing !== undefined) out.letterSpacing = s.letterSpacing;
  return out;
}

/** A block's children as its runs: strings as words in the style around
 * them, each nested ReadingText or Text adding its own style, and its
 * onPress making its words a link (the link's id is its place in
 * `presses`). A RunMaker component is read through its asRuns. Anything
 * else in a block is a mistake in the caller and throws. Pure but for
 * filling `presses` and calling env.listensTo. */
export function runsOf(children: ReactNode, presses: (() => void)[], env: RunEnv, around: Omit<TextRun, "text"> = {}, link?: string): TextRun[] {
  const out: TextRun[] = [];
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (typeof child === "string" || typeof child === "number") {
      const text = String(child);
      if (text) out.push({ ...around, text, ...(link ? { link } : {}) });
      return;
    }
    if (!isValidElement(child)) throw new Error("ReadingText: a selectable block holds only words and runs");
    const type = child.type as unknown;
    const maker = (type as Partial<RunMaker<unknown>> | null)?.asRuns;
    if (maker) {
      out.push(...runsOf(maker(child.props, env), presses, env, around, link));
      return;
    }
    if (type === ReadingText || type === RNText) {
      const props = (child as ReactElement<TextProps>).props;
      let id = link;
      if (props.onPress) {
        id = String(presses.length);
        presses.push(() => props.onPress?.(undefined as never));
      }
      out.push(...runsOf(props.children, presses, env, { ...around, ...runStyle(props.style) }, id));
      return;
    }
    throw new Error("ReadingText: a selectable block holds only words and ReadingText, Text or RunMaker runs");
  });
  return out;
}

/** Text that is selectable when asked; see the top of this file. `fit`: a
 * block whose width is its words' (a chat bubble), not its parent's. */
export function ReadingText(props: TextProps & { fit?: boolean }) {
  const { fit, ...rest } = props;
  if (readingRole(Platform.OS, props.selectable) === "plain") return <RNText {...rest} />;
  return <ReadingBlock {...rest} fit={fit} />;
}

/** React Native Text's own size, for a block given none. */
const DEFAULT_SIZE = 14;

/** A selectable block on a phone: its children read as runs, drawn by the
 * native text view. */
function ReadingBlock({ children, style, testID, fit, accessibilityRole }: TextProps & { fit?: boolean }) {
  const colors = useColors();
  const scheme = useScheme();
  // Listen's nodes this block's runs were read from, found while reading
  // them; the block is drawn again when any of their light changes.
  const nodes: [string, string][] = [];
  const now: (() => void)[] = [];
  const built = runsOf(children, now, { colors, scheme, listensTo: (section, key) => nodes.push([section, key]) });
  const sections = [...new Set(nodes.map(([s]) => s))].join("\n");
  const subscribe = useCallback((fn: () => void) => {
    const offs = sections ? sections.split("\n").map((s) => paint.subscribe(s, fn)) : [];
    return () => offs.forEach((off) => off());
  }, [sections]);
  const lightOf = () => nodes.map(([s, k]) => paint.nodeSnapshot(s, k)).join("|");
  useSyncExternalStore(subscribe, lightOf, lightOf);
  // The runs change only when the words or their styles do, so the native
  // view is given a new paragraph only then. The press handlers are this
  // draw's (a link's id is its place among them): a press always calls the
  // handler the screen drew last, never one from an older draw.
  const key = JSON.stringify(built);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content
  const runs = useMemo(() => built, [key]);
  const onLink = (id: string) => now[Number(id)]?.();
  // The paragraph's text style (a font size and an ink always set) and the
  // box's (margins, padding), apart; the same objects while they stand.
  const styleKey = JSON.stringify(StyleSheet.flatten(style) ?? null) + colors.text;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content
  const { text, box } = useMemo(() => blockStyle(style, colors.text), [styleKey]);
  return <RichTextView runs={runs} textStyle={text} style={box} selectable header={accessibilityRole === "header"} onLinkPress={now.length ? onLink : undefined} fitContent={fit} testID={testID} />;
}

/** A block's style, flattened, as the paragraph's text style (with a font
 * size and an ink always set: the text view never draws at a size nobody
 * chose) and its box's style. Pure. */
export function blockStyle(style: StyleProp<TextStyle>, ink: string): { text: ParagraphStyle; box: ViewStyle | undefined } {
  const { words, box } = splitStyle((StyleSheet.flatten(style) ?? {}) as Record<string, unknown>);
  const w = words as TextStyle;
  return { text: { ...w, fontSize: w.fontSize || DEFAULT_SIZE, color: w.color ?? ink } as ParagraphStyle, box: box as ViewStyle | undefined };
}
