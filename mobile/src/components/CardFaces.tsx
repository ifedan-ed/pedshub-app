// The faces of the cards that are more than a sentence, drawn as the website
// draws them (frontend/src/components/cards/StructuredStudy.jsx and
// OcclusionImage.jsx), laid out for a thumb: a table with cells hidden, an
// ordering, a matching, a list to recall, a picture with parts covered, and
// a diagram with boxes hidden. Nothing here needs a drag.
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import Svg, { Ellipse, Polygon, Rect } from "react-native-svg";

import { SvgPicture, Unavailable, useSvg } from "./Picture";

import { pictureHeaders, uploadUrl } from "@/lib/api";
import { phoneSvg } from "@/lib/figure";
import { orderingMarks } from "@/lib/grading";
import { plainWikiText as words } from "@/lib/highlights";
import { makeStyles, useColors } from "@/lib/theme";
import type { OcclusionMask } from "@/lib/types";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { tap } from "./ui";

/** A small table with this card's cells hidden until the reveal. */
export function TableCloze({ columns, rows, cells, revealed }: { columns: string[]; rows: string[][]; cells: [number, number][]; revealed: boolean }) {
  const st = useStyles();
  const asked = new Set(cells.map(([r, c]) => `${r},${c}`));
  return (
    <ScrollView horizontal style={st.tableWrap} contentContainerStyle={{ minWidth: "100%" }}>
      <View style={st.table} accessibilityRole="summary">
        <View style={[st.tr, st.thead]}>
          {columns.map((name, j) => <Text key={j} style={[st.cell, st.th]}>{words(name)}</Text>)}
        </View>
        {rows.map((row, i) => (
          <View key={i} style={st.tr}>
            {row.map((value, j) => {
              const hidden = asked.has(`${i},${j}`);
              return (
                <Text key={j} style={[st.cell, j === 0 && st.th, hidden && st.asked]} accessibilityLabel={hidden && !revealed ? "Hidden" : undefined}>
                  {hidden && !revealed ? "[…]" : words(value)}
                </Text>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

/** Put the items in order with the arrows beside each. `arrangement` is the
 * true index of each item, in the order shown. */
export function OrderingStudy({ items, arrangement, onArrange, revealed }: { items: string[]; arrangement: number[]; onArrange: (next: number[]) => void; revealed: boolean }) {
  const colors = useColors();
  const st = useStyles();
  const move = (from: number, to: number) => {
    if (revealed || to < 0 || to >= arrangement.length) return;
    tap();
    const next = [...arrangement];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onArrange(next);
  };
  const marks = revealed ? orderingMarks(arrangement) : [];
  return (
    <View style={st.block}>
      <View style={{ gap: 6 }}>
        {arrangement.map((item, position) => (
          <View key={item} style={[st.row, revealed && (marks[position] ? st.right : st.wrong)]}>
            <Text style={st.pos}>{position + 1}</Text>
            <Text style={[st.rowText, revealed && { color: marks[position] ? colors.correctFg : colors.wrongFg }]}>{words(items[item])}</Text>
            {revealed ? (
              <Text style={[st.verdict, { color: marks[position] ? colors.correctFg : colors.wrongFg }]}>
                {marks[position] ? "✓" : `✗ belongs at ${item + 1}`}
              </Text>
            ) : (
              <View style={{ flexDirection: "row", gap: 4 }}>
                <Arrow label={`Move ${words(items[item])} up`} icon="up" disabled={position === 0} onPress={() => move(position, position - 1)} />
                <Arrow label={`Move ${words(items[item])} down`} icon="down" disabled={position === arrangement.length - 1} onPress={() => move(position, position + 1)} />
              </View>
            )}
          </View>
        ))}
      </View>
      {revealed && marks.some((m) => !m) ? (
        <View style={{ marginTop: 10, gap: 2 }} accessibilityLabel="The right order">
          {items.map((item, i) => <Text key={i} style={st.answerLine}>{i + 1}. {words(item)}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ label, icon, disabled, onPress }: { label: string; icon: "up" | "down"; disabled: boolean; onPress: () => void }) {
  const st = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[st.arrow, disabled && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={st.arrowText}>{icon === "up" ? "↑" : "↓"}</Text>
    </Pressable>
  );
}

/** Match each left-hand item to one right-hand item, chosen from a list. */
export function MatchingStudy({ pairs, shuffled, chosen, onChoose, revealed }: {
  pairs: { left: string; right: string }[]; shuffled: number[]; chosen: Record<number, number | null>;
  onChoose: (next: Record<number, number | null>) => void; revealed: boolean;
}) {
  const colors = useColors();
  const st = useStyles();
  const [picking, setPicking] = useState<number | null>(null);
  return (
    <View style={[st.block, { gap: 8 }]}>
      {pairs.map((pair, i) => {
        const pick = chosen[i];
        const right = pick === i;
        return (
          <View key={i} style={[st.match, revealed && (right ? st.right : st.wrong)]}>
            <Text style={st.matchLeft}>{words(pair.left)}</Text>
            <Pressable disabled={revealed} onPress={() => { tap(); setPicking(i); }} style={st.select}
              accessibilityRole="button" accessibilityLabel={`Match for ${words(pair.left)}: ${pick != null && pairs[pick] ? words(pairs[pick].right) : "Choose"}`}>
              <Text style={[st.selectText, pick == null && { color: colors.subtle }]} numberOfLines={2}>
                {pick != null && pairs[pick] ? words(pairs[pick].right) : "Choose…"}
              </Text>
              {!revealed ? <Icon name="down" size={18} color={colors.muted} /> : null}
            </Pressable>
            {revealed ? (
              <Text style={[st.verdict, { color: right ? colors.correctFg : colors.wrongFg }]}>{right ? "✓ Right" : `✗ ${words(pair.right)}`}</Text>
            ) : null}
          </View>
        );
      })}
      <Sheet open={picking != null} title={picking != null ? words(pairs[picking]?.left) : ""} onClose={() => setPicking(null)}>
        <ScrollView style={{ maxHeight: 420 }}>
          {[null, ...shuffled].map((index) => (
            <Pressable key={index ?? "none"} style={st.option} accessibilityRole="button"
              onPress={() => { tap(); if (picking != null) onChoose({ ...chosen, [picking]: index }); setPicking(null); }}>
              <Text style={[st.optionText, index == null && { color: colors.muted }]}>{index == null ? "Choose…" : words(pairs[index].right)}</Text>
              {picking != null && chosen[picking] === index && index != null ? <Icon name="check" size={18} color={colors.primary} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

/** Name the items. Typing is optional; on the reveal each item is marked got
 * or missed by the learner, with what the typing already named ticked. */
export function ListRecallStudy({ items, typed, onType, marks, onMark, revealed }: {
  items: string[]; typed: string; onType: (v: string) => void; marks: boolean[]; onMark: (m: boolean[]) => void; revealed: boolean;
}) {
  const colors = useColors();
  const st = useStyles();
  if (!revealed) {
    return (
      <View style={st.block}>
        <Text style={st.help}>Recall all {items.length}</Text>
        <TextInput style={st.typed} multiline value={typed} onChangeText={onType} textAlignVertical="top"
          accessibilityLabel={`Recall all ${items.length}`} autoCorrect={false} />
      </View>
    );
  }
  return (
    <View style={[st.block, { gap: 6 }]}>
      <Text style={st.help}>Mark what you recalled</Text>
      {items.map((item, i) => (
        <Pressable key={i} onPress={() => { tap(); onMark(marks.map((m, j) => (j === i ? !m : m))); }}
          style={[st.row, marks[i] ? st.right : st.wrong]} accessibilityRole="checkbox" accessibilityState={{ checked: !!marks[i] }} accessibilityLabel={words(item)}>
          <View style={[st.box, marks[i] && st.boxOn]}>{marks[i] ? <Icon name="check" size={14} color={colors.onFill} strokeWidth={3} /> : null}</View>
          <Text style={[st.rowText, { color: marks[i] ? colors.correctFg : colors.wrongFg }]}>{words(item)}</Text>
          <Text style={[st.verdict, { color: marks[i] ? colors.correctFg : colors.wrongFg }]}>{marks[i] ? "✓ got" : "✗ missed"}</Text>
        </Pressable>
      ))}
      {typed ? <Text style={st.youWrote}>You wrote: {typed.split("\n").filter(Boolean).join(" · ")}</Text> : null}
    </View>
  );
}

/** Which masks one card asks about: the one at `index`, and every mask
 * sharing its group (the server's card_types.asked_masks). */
export function askedMasks(masks: OcclusionMask[] = [], index = 0): number[] {
  const target = masks[index];
  if (!target) return [];
  if (!target.group) return [index];
  return masks.map((m, i) => (m.group === target.group ? i : -1)).filter((i) => i >= 0);
}

function MaskShape({ mask, look }: { mask: OcclusionMask; look: "asked" | "other" | "revealed" }) {
  const colors = useColors();
  const paint = look === "asked" ? { fill: colors.primary, stroke: colors.primary, strokeWidth: 2 }
    // The masks not asked about are the website's amber in both themes: they sit on the picture, not the page.
    : look === "other" ? { fill: "#f3c969", stroke: "#c9962a", strokeWidth: 2 }
      : { fill: "transparent", stroke: colors.primary, strokeWidth: 3, strokeDasharray: "6 4" };
  const shape = mask.shape || "rect";
  if (shape === "ellipse") return <Ellipse cx={mask.x + mask.w / 2} cy={mask.y + mask.h / 2} rx={mask.w / 2} ry={mask.h / 2} vectorEffect="non-scaling-stroke" {...paint} />;
  if (shape === "polygon" && Array.isArray(mask.points) && mask.points.length >= 3) {
    return <Polygon points={mask.points.map((p) => `${p[0]},${p[1]}`).join(" ")} vectorEffect="non-scaling-stroke" {...paint} />;
  }
  return <Rect x={mask.x} y={mask.y} width={mask.w} height={mask.h} vectorEffect="non-scaling-stroke" {...paint} />;
}

/** A picture with regions hidden: Anki's image occlusion, in its two modes.
 * Masks are in the picture's 0–1 coordinates, drawn over it at any size. */
export function OcclusionImage({ src, masks, index, asked, mode, revealed }: {
  src: string; masks: OcclusionMask[]; index: number; asked?: number[]; mode: "hide_one" | "hide_all"; revealed: boolean;
}) {
  const st = useStyles();
  const ask = asked && asked.length ? asked : askedMasks(masks, index);
  const askSet = new Set(ask);
  const first = masks[ask[0]];
  const labels = [...new Set(ask.map((i) => masks[i]?.label).filter(Boolean))] as string[];
  const uri = uploadUrl(src) || "";
  const svg = /\.svg(?:[?#]|$)/i.test(src);
  const [learnt, setLearnt] = useState<number | null>(null);
  // A drawing loads as every other in the app (Picture's useSvg): cached,
  // asked for again, and saying so when it can't be had.
  const drawing = useSvg(svg ? uri : "");
  const drawn = drawing.drawn;
  const ratio = svg ? (drawn ? drawing.ratio : null) : learnt;
  if (svg && drawing.failed) return <Unavailable style={[st.occl, { aspectRatio: 1.5 }]} onRetry={drawing.retry} />;
  return (
    <View style={[st.occl, { aspectRatio: ratio || 1.5 }]} accessibilityRole="image"
      accessibilityLabel={revealed ? `Revealed: ${labels.join(", ") || "the hidden part"}` : "Picture with a part hidden"}>
      {svg ? (drawn ? <SvgPicture drawn={drawn} /> : null) : (
        <Image source={{ uri, headers: pictureHeaders(uri) }} style={StyleSheet.absoluteFill} contentFit="fill"
          onLoad={(e) => { if (e.source?.width && e.source?.height) setLearnt(e.source.width / e.source.height); }} />
      )}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none">
        {masks.map((mask, i) => {
          if (askSet.has(i)) return <MaskShape key={i} mask={mask} look={revealed ? "revealed" : "asked"} />;
          if (mode === "hide_all") return <MaskShape key={i} mask={mask} look="other" />;
          return null;
        })}
      </Svg>
      {first ? (
        <View pointerEvents="none" style={[st.marker, { left: `${(first.x + first.w / 2) * 100}%`, top: `${(first.y + first.h / 2) * 100}%` }]}>
          {!revealed ? <Text style={st.markerQ}>?</Text> : labels.length ? <Text style={st.markerLabel}>{labels.join(" · ")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** A diagram the server drew from a spec, with its boxes hidden or shown. */
export function DiagramFace({ svg, credit }: { svg: string; credit?: string }) {
  const st = useStyles();
  const drawn = useMemo(() => phoneSvg(svg), [svg]);
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
  const ratio = box && +box[2] > 0 ? +box[1] / +box[2] : 1.5;
  if (!svg) return null;
  return (
    <View style={{ marginTop: 10 }}>
      {/* Drawn on white by the server, so white in dark too. */}
      <View style={{ width: "100%", aspectRatio: ratio, backgroundColor: "#fff" }}><SvgPicture drawn={drawn} /></View>
      {credit ? <Text style={st.credit}>{credit}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  block: { marginTop: 12 },
  tableWrap: { marginTop: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  table: { minWidth: "100%" },
  thead: { backgroundColor: colors.faint },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border },
  cell: { minWidth: 110, maxWidth: 220, flexGrow: 1, flexBasis: 0, padding: 8, color: colors.text, fontSize: 14.5, lineHeight: 20 },
  th: { fontWeight: "700" },
  asked: { backgroundColor: colors.primarySoft, color: colors.primary, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: colors.card },
  right: { borderColor: colors.correctBd, backgroundColor: colors.correctBg },
  wrong: { borderColor: colors.wrongBd, backgroundColor: colors.wrongBg },
  pos: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bg, textAlign: "center", lineHeight: 24, color: colors.muted, fontWeight: "800", fontSize: 13, overflow: "hidden" },
  rowText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  verdict: { fontWeight: "700", fontSize: 13.5 },
  arrow: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  arrowText: { color: colors.primary, fontSize: 18, fontWeight: "800" },
  answerLine: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  match: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 6, backgroundColor: colors.card },
  matchLeft: { color: colors.text, fontSize: 15, fontWeight: "700" },
  select: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, backgroundColor: colors.card },
  selectText: { flex: 1, color: colors.text, fontSize: 15 },
  option: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: colors.border },
  optionText: { flex: 1, color: colors.text, fontSize: 16 },
  help: { color: colors.muted, fontSize: 14, marginBottom: 6 },
  typed: { minHeight: 110, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 10, fontSize: 15.5, color: colors.text, backgroundColor: colors.card },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  boxOn: { backgroundColor: colors.ok, borderColor: colors.ok },
  youWrote: { color: colors.muted, fontSize: 13.5, marginTop: 4 },
  occl: { width: "100%", marginTop: 10, backgroundColor: colors.fill, borderRadius: 10, overflow: "hidden" },
  marker: { position: "absolute", transform: [{ translateX: -14 }, { translateY: -14 }], minWidth: 28, minHeight: 28, alignItems: "center", justifyContent: "center" },
  markerQ: { color: colors.onFill, fontWeight: "800", fontSize: 17 },
  markerLabel: { backgroundColor: colors.card, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, fontSize: 13, fontWeight: "700", overflow: "hidden" },
  credit: { color: colors.subtle, fontSize: 12, marginTop: 4, textAlign: "right" },
}));
