// Statistics, as the website's page (frontend/src/pages/FlashcardStatsPage.jsx):
// today, the reviews of the last month, three months or year, true
// retention, what is coming up, the cards by state and how far out, and a
// year of study, for every deck or one deck with its sub-decks.
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";

import { DeckPicker } from "@/components/DeckPicker";
import { ScreenHead } from "@/components/ScreenHead";
import { Button, ErrorBox, Loading, Segmented } from "@/components/ui";
import * as DS from "@/lib/deckStudy";
import { countAxis } from "@/lib/countAxis";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

// The website's palette: the chart's first four categorical colours, the
// same in both themes (mid-tones that read on the white card and the navy
// one alike), and its blue ramp, which the theme turns round in dark.
const KINDS = [
  { key: "learning", label: "Learning", color: "#2a78d6" },
  { key: "relearning", label: "Relearning", color: "#eb6834" },
  { key: "young", label: "Young", color: "#1baf7a" },
  { key: "mature", label: "Mature", color: "#eda100" },
] as const;
const useHeat = makeStyles((colors) => [colors.border, colors.heat1, colors.heat2, colors.heat3, colors.heat4]);
const RANGES: ["30" | "90" | "365", string][] = [["30", "Month"], ["90", "3 months"], ["365", "Year"]];
const PERIODS: [string, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["year", "Last year"]];
const COUNTS: [string, string][] = [["new", "New"], ["learning", "Learning"], ["relearning", "Relearning"], ["young", "Young"], ["mature", "Mature"], ["suspended", "Suspended"], ["buried", "Buried"], ["withdrawn", "Withdrawn"]];

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const sumKinds = (d: DS.DayReviews) => KINDS.reduce((s, k) => s + d[k.key], 0);

export default function CardStats() {
  const colors = useColors();
  const st = useStyles();
  const params = useLocalSearchParams<{ deck?: string }>();
  const [deckId, setDeckId] = useState(params.deck || "");
  const [days, setDays] = useState<"30" | "90" | "365">("30");
  const stats = useQuery({ queryKey: ["card-stats", deckId, days], queryFn: () => DS.stats(deckId, Number(days)), placeholderData: (prev) => prev });
  const s = stats.data;

  const totals = { learning: 0, relearning: 0, young: 0, mature: 0, minutes: 0 };
  for (const d of s?.reviews_per_day || []) {
    for (const k of KINDS) totals[k.key] += d[k.key];
    totals.minutes += d.minutes;
  }
  const studied = (s?.reviews_per_day || []).filter((d) => sumKinds(d) > 0).length;
  const reviewTotal = KINDS.reduce((n, k) => n + totals[k.key], 0);

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Statistics" />
      <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 12, paddingBottom: 40 }}>
        <DeckPicker value={deckId} onChange={setDeckId} />
        <Segmented value={days} onChange={setDays} options={RANGES} />
        {stats.error && !s ? <ErrorBox message={(stats.error as Error).message || "Could not load your statistics"} onRetry={() => stats.refetch()} /> : null}
        {!s ? (stats.error ? null : <Loading />) : (
          <View style={{ gap: 12, opacity: stats.isPlaceholderData ? 0.5 : 1 }}>
            <View style={st.tiles}>
              <Tile n={String(s.today.cards)} label="cards today" />
              <Tile n={String(s.today.minutes)} label="minutes today" />
              <Tile n={pct(s.today.retention)} label="kept today" />
              <Tile n={String(s.streak)} label="day streak" />
            </View>

            <Section title="Reviews">
              <Text style={st.note}>{reviewTotal} review{reviewTotal === 1 ? "" : "s"} on {studied} of {days} days{totals.minutes ? `, ${Math.round(totals.minutes)} minutes` : ""}</Text>
              <View style={st.legend}>
                {KINDS.map((k) => (
                  <View key={k.key} style={st.legendItem}><View style={[st.swatch, { backgroundColor: k.color }]} /><Text style={st.legendText}>{k.label} {totals[k.key]}</Text></View>
                ))}
              </View>
              <ReviewBars days={s.reviews_per_day} />
            </Section>

            <Section title="True retention">
              <View style={st.table}>
                <View style={[st.tr, st.thead]}>{["", "Young", "Mature", "All"].map((h, i) => <Text key={i} style={[st.td, i === 0 && st.tdFirst, st.th]}>{h}</Text>)}</View>
                {PERIODS.map(([key, label]) => {
                  const row = s.retention.find((r) => r.period === key);
                  return (
                    <View key={key} style={st.tr}>
                      <Text style={[st.td, st.tdFirst, st.th]}>{label}</Text>
                      <Text style={st.td}>{pct(row?.young)} <Text style={st.n}>({row?.young_count || 0})</Text></Text>
                      <Text style={st.td}>{pct(row?.mature)} <Text style={st.n}>({row?.mature_count || 0})</Text></Text>
                      <Text style={[st.td, { fontWeight: "800" }]}>{pct(row?.total)} <Text style={st.n}>({row?.total_count || 0})</Text></Text>
                    </View>
                  );
                })}
              </View>
            </Section>

            <Section title="Coming up">
              <Text style={st.note}>{s.forecast[0]?.due || 0} due today · {s.forecast.slice(1, 8).reduce((n, d) => n + d.due, 0)} in the week after</Text>
              <ForecastBars days={s.forecast} />
            </Section>

            <Section title="Your cards">
              <Text style={st.note}>{s.counts.total} card{s.counts.total === 1 ? "" : "s"}</Text>
              <View style={st.counts}>
                {COUNTS.map(([key, label]) => (
                  <View key={key} style={st.count}><Text style={st.countN}>{s.counts[key] || 0}</Text><Text style={st.countLabel}>{label}</Text></View>
                ))}
              </View>
              <Text style={st.h3}>How far out the reviews are</Text>
              {s.intervals.map((band) => {
                const most = Math.max(1, ...s.intervals.map((b) => b.cards));
                return (
                  <View key={band.label} style={st.band}>
                    <Text style={st.bandLabel}>{band.label}</Text>
                    <View style={st.bandBar}><View style={[st.bandFill, { width: `${(band.cards / most) * 100}%` }]} /></View>
                    <Text style={st.bandN}>{band.cards}</Text>
                  </View>
                );
              })}
            </Section>

            <Section title="A year of study">
              <Text style={st.note}>{s.days_studied} day{s.days_studied === 1 ? "" : "s"} studied</Text>
              <Heatmap days={s.calendar} />
            </Section>

            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button small label="Browse your cards" onPress={() => router.push({ pathname: "/my-cards", params: deckId ? { deck: deckId } : {} })} style={{ flex: 1 }} />
              <Button small label="Custom study" onPress={() => router.push({ pathname: "/custom-study", params: deckId ? { deck: deckId } : {} })} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ n, label }: { n: string; label: string }) {
  const st = useStyles();
  return <View style={st.tile}><Text style={st.tileN}>{n}</Text><Text style={st.tileLabel}>{label}</Text></View>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const st = useStyles();
  return <View style={st.section}><Text style={st.h2}>{title}</Text>{children}</View>;
}

const W = 340;
const PAD = { l: 30, r: 4, t: 8, b: 20 };

/** A stacked bar per day: the reviews of each kind. */
function ReviewBars({ days }: { days: DS.DayReviews[] }) {
  const colors = useColors();
  const H = 170;
  // Whole-number lines and labels, each on its own line (lib/countAxis).
  const { top, ticks } = countAxis(Math.max(0, ...days.map(sumKinds)));
  const slot = (W - PAD.l - PAD.r) / Math.max(1, days.length);
  const bar = Math.max(1, slot - (slot > 4 ? 1.5 : 0.5));
  const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / top);
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={`Reviews per day for the last ${days.length} days`}>
      {ticks.map((v) => (
        <Line key={v} x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
      ))}
      {ticks.map((v) => (
        <SvgText key={`t${v}`} x={PAD.l - 4} y={y(v) + 4} fontSize={10} fill={colors.muted} textAnchor="end">{v}</SvgText>
      ))}
      {days.flatMap((d, i) => {
        let base = 0;
        const x = PAD.l + i * slot;
        return KINDS.filter((k) => d[k.key] > 0).map((k) => {
          const top = y(base + d[k.key]);
          const height = y(base) - top;
          base += d[k.key];
          return <Rect key={`${d.date}${k.key}`} x={x} y={top} width={bar} height={Math.max(0, height)} fill={k.color} />;
        });
      })}
      {[0, Math.floor(days.length / 2), days.length - 1].filter((i) => days[i]).map((i) => (
        <SvgText key={`d${i}`} x={PAD.l + i * slot + slot / 2} y={H - 5} fontSize={10} fill={colors.muted} textAnchor="middle">{shortDate(days[i].date)}</SvgText>
      ))}
    </Svg>
  );
}

/** Reviews falling due each day for the next month. */
function ForecastBars({ days }: { days: { date: string; due: number }[] }) {
  const colors = useColors();
  const H = 140;
  const { top, ticks } = countAxis(Math.max(0, ...days.map((d) => d.due)));
  const slot = (W - PAD.l - PAD.r) / Math.max(1, days.length);
  const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / top);
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} accessibilityLabel="Reviews due each day for the next month">
      {ticks.map((v) => <Line key={v} x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />)}
      {ticks.map((v) => <SvgText key={`t${v}`} x={PAD.l - 4} y={y(v) + 4} fontSize={10} fill={colors.muted} textAnchor="end">{v}</SvgText>)}
      {days.map((d, i) => (d.due > 0
        ? <Rect key={d.date} x={PAD.l + i * slot + 0.5} y={y(d.due)} width={Math.max(1, slot - 1)} height={y(0) - y(d.due)} fill={KINDS[0].color} />
        : null))}
      {[0, 15, 30].filter((i) => days[i]).map((i) => (
        <SvgText key={`d${i}`} x={PAD.l + i * slot + slot / 2} y={H - 5} fontSize={10} fill={colors.muted} textAnchor="middle">{i === 0 ? "Today" : `+${i}d`}</SvgText>
      ))}
    </Svg>
  );
}

/** A year of reviews, a square a day, light to dark; scrolls sideways. */
function Heatmap({ days }: { days: { date: string; count: number }[] }) {
  const heat = useHeat();
  const st = useStyles();
  const scroller = useRef<ScrollView>(null);
  if (!days.length) return null;
  const max = Math.max(1, ...days.map((d) => d.count));
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const first = new Date(`${days[0].date}T00:00:00`).getDay();
  const cells: ({ date: string; count: number } | null)[] = [...Array(first).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    // Opens at the latest weeks, as soon as the year has been laid out.
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 3 }}
      onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })} accessibilityLabel="Reviews each day over the last year">
      {weeks.map((week, w) => (
        <View key={w} style={{ gap: 3 }}>
          {week.map((d, i) => <View key={d ? d.date : `x${i}`} style={[st.heat, { backgroundColor: d ? heat[level(d.count)] : "transparent" }]} />)}
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "48.5%", backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12 },
  tileN: { color: colors.text, fontSize: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  tileLabel: { color: colors.muted, fontSize: 13.5, fontWeight: "600" },
  section: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 8 },
  h2: { color: colors.text, fontSize: 17, fontWeight: "800" },
  h3: { color: colors.text, fontSize: 14.5, fontWeight: "800", marginTop: 6 },
  note: { color: colors.muted, fontSize: 13.5 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { color: colors.muted, fontSize: 12.5, fontWeight: "600" },
  table: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  tr: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.border },
  thead: { backgroundColor: colors.faint, borderTopWidth: 0 },
  td: { flex: 1, paddingVertical: 7, paddingHorizontal: 5, color: colors.text, fontSize: 13, fontVariant: ["tabular-nums"] },
  tdFirst: { flex: 1.25 },
  th: { fontWeight: "700" },
  n: { color: colors.subtle, fontSize: 11.5 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: { width: "23%", minWidth: 70, paddingVertical: 6 },
  countN: { color: colors.text, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
  countLabel: { color: colors.muted, fontSize: 12 },
  band: { flexDirection: "row", alignItems: "center", gap: 8 },
  bandLabel: { width: 84, color: colors.muted, fontSize: 13 },
  bandBar: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: "hidden" },
  bandFill: { height: 10, backgroundColor: KINDS[0].color },
  bandN: { width: 44, textAlign: "right", color: colors.text, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  heat: { width: 11, height: 11, borderRadius: 2 },
}));
