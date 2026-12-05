// A run of an article's text as Listen's read-along draws it: the part of
// the sentence being read in soft yellow, the word in a stronger one (when
// the clip has its own timings), and a search's words marked as before, on
// top of the sentence's yellow (the mark keeps its underline). While
// Listen is open the run is also cut where its sentences start, and a tap on
// a part reads from the start of that sentence (W41).
//
// Each run asks the read-along store (lib/listen/paint) for its own part of
// the light and is drawn again only when that answer changes: a few runs
// per word, never the whole paragraph. With Listen closed it is drawn
// exactly as the text always was.
//
// Every piece is a ReadingText (components/ReadingText). Inside a
// selectable paragraph the paragraph's native text view reads the run
// through SpokenText.asRuns (the same pieces, with no hooks) and follows the
// node's light itself, so the words select across the lit ones and a tap on
// a sentence still reads from it. Outside one (a table's cell) it is React
// Native's Text, as before.
import { memo, useCallback, useSyncExternalStore, type ReactNode } from "react";
import { type StyleProp, type TextStyle } from "react-native";

import { ReadingText as Text, type RunMaker } from "@/components/ReadingText";
import * as paint from "@/lib/listen/paint";
import { splitHits } from "@/lib/searchHit";
import { makeStyles, type Palette } from "@/lib/theme";

/** The read-along's marks in one palette: the website's mark.search-hit (its
 * yellow, and its amber edge as an underline), the sentence and the word. */
export const marksOf = (colors: Palette) => ({
  hit: { backgroundColor: colors.hitBg, textDecorationLine: "underline", textDecorationColor: colors.hitEdge } as const,
  sentence: { backgroundColor: colors.listenSentence } as const,
  word: { backgroundColor: colors.listenWord } as const,
});
/** The marks in the phone's scheme, made once for each. */
export const useMarks = makeStyles(marksOf);

/** Text with the words a search was for marked (`hit`: useMarks().hit); as it was when there are none. */
export function markHits(text: string, hits: RegExp | null | undefined, hit: ReturnType<typeof marksOf>["hit"]) {
  const parts = splitHits(text, hits || null);
  if (!parts.some((p) => p.hit)) return text;
  return parts.map((p, i) => (p.hit ? <Text key={i} style={hit} testID="search-hit">{p.text}</Text> : p.text));
}

type Range = [number, number];
const range = (spec: string | undefined): Range | null => {
  if (!spec) return null;
  const [a, b] = spec.split("-").map(Number);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : null;
};

type SpokenProps = {
  section: string;
  /** The run's key in the section's text (lib/listen/pageText). */
  nodeKey: string;
  text: string;
  style?: StyleProp<TextStyle>;
  /** The words a search was for (lib/searchHit). */
  hits?: RegExp | null;
  /** False inside a link, whose press is its own. */
  tappable?: boolean;
  /** Inside a key point or a coloured highlight: its own colours stay, only the word is lit. */
  inMark?: boolean;
  testID?: string;
};

const SpokenTextView = memo(function SpokenText(props: SpokenProps) {
  const marks = useMarks();
  const sub = useCallback((fn: () => void) => paint.subscribe(props.section, fn), [props.section]);
  const snap = useSyncExternalStore(sub, () => paint.nodeSnapshot(props.section, props.nodeKey), () => "");
  return spokenPieces(props, marks, snap);
});

/** The run as its pieces, for the node's current light (`snap`,
 * lib/listen/paint nodeSnapshot): ReadingText and strings only, no hooks,
 * so a selectable paragraph's text view can read them as its runs. */
function spokenPieces({ section, nodeKey, text, style, hits, tappable = true, inMark = false, testID }: SpokenProps,
  marks: ReturnType<typeof marksOf>, snap: string): ReactNode {
  if (!snap) return <Text style={style} testID={testID}>{markHits(text, hits, marks.hit)}</Text>;

  const [sentenceSpec, wordSpec] = snap.slice(1).split("|");
  const sentence = range(sentenceSpec);
  const word = range(wordSpec);
  const parts = tappable && snap[0] === "t" ? paint.segmentsFor(section, nodeKey) : [];

  // Every place something starts or stops: a search's word, the sentence,
  // the word being said, a sentence a tap reads from.
  const hitRanges: Range[] = [];
  let at = 0;
  for (const p of splitHits(text, hits || null)) {
    if (p.hit) hitRanges.push([at, at + p.text.length]);
    at += p.text.length;
  }
  const cuts = new Set<number>([0, text.length]);
  hitRanges.forEach(([a, b]) => { cuts.add(a); cuts.add(b); });
  for (const r of [sentence, word]) if (r) { cuts.add(Math.max(0, Math.min(text.length, r[0]))); cuts.add(Math.max(0, Math.min(text.length, r[1]))); }
  parts.forEach((p) => cuts.add(p.start));
  const edges = [...cuts].sort((a, b) => a - b);

  const inside = (r: Range | null, a: number, b: number) => !!r && a >= r[0] && b <= r[1];
  const partOf = (a: number) => {
    let found = -1;
    parts.forEach((p, i) => { if (p.start <= a) found = i; });
    return found;
  };
  const groups: { part: number; runs: ReactNode[] }[] = [];
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const a = edges[i];
    const b = edges[i + 1];
    if (b <= a) continue;
    const piece = text.slice(a, b);
    const isHit = hitRanges.some((r) => inside(r, a, b));
    const isWord = inside(word, a, b);
    const isSentence = inside(sentence, a, b);
    // The word over the search's mark over the sentence; inside a key
    // point its own colours stand, and only the word shows.
    const runStyle = [isHit && marks.hit, isSentence && !isHit && !inMark && marks.sentence, isWord && marks.word];
    const id = isHit ? "search-hit" : isWord ? "listen-word" : isSentence && !inMark ? "listen-sentence" : undefined;
    const run = isHit || isWord || (isSentence && !inMark)
      ? <Text key={a} style={runStyle} testID={id}>{piece}</Text>
      : piece;
    const part = partOf(a);
    const last = groups[groups.length - 1];
    if (last && last.part === part) last.runs.push(run);
    else groups.push({ part, runs: [run] });
  }
  // Listening, but this section's map has not come: the whole run is one
  // part, and a tap fetches the map and reads from its first sentence.
  if (tappable && !parts.length) {
    return (
      <Text style={style} testID={testID} onPress={() => { paint.tapNode(section, nodeKey); }} suppressHighlighting>
        {groups.flatMap((g) => g.runs)}
      </Text>
    );
  }
  return (
    <Text style={style} testID={testID}>
      {groups.map((g, i) => (g.part >= 0
        ? <Text key={`p${i}`} onPress={() => paint.tapSegment(section, parts[g.part])} suppressHighlighting>{g.runs}</Text>
        : g.runs))}
    </Text>
  );
}

/** Inside a selectable paragraph: the same pieces, the paragraph following
 * the node's light (components/ReadingText, RunMaker). */
export const SpokenText = Object.assign(SpokenTextView, {
  asRuns: (props: SpokenProps, env) => {
    env.listensTo(props.section, props.nodeKey);
    return spokenPieces(props, marksOf(env.colors), paint.nodeSnapshot(props.section, props.nodeKey));
  },
} satisfies RunMaker<SpokenProps>);
