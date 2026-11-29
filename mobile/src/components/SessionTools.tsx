// What a session has beside the question, as on the website: lab reference
// values, a calculator, and a way to tell an educator a question is wrong.
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { Icon } from "@/components/Icon";
import { Button, Chip, ErrorBox, Loading, tap } from "@/components/ui";
import { api } from "@/lib/api";
import { calculate, showResult } from "@/lib/calc";
import { makeStyles, useColors } from "@/lib/theme";
import { LengthHint, tooLong } from "@/components/LengthHint";

/** The longest feedback message the server takes (FEEDBACK_MAX_CHARS). */
const FEEDBACK_MAX = 2000;

// --- lab values ------------------------------------------------------------

type LabRow = { id: number; name: string; group: string; reference_range: string; units: string; age_group: string; specimen: string; is_published: boolean };

/** The typed text, marked wherever it occurs, as the website marks it. */
function Hit({ text, query, style }: { text?: string | null; query: string; style?: any }) {
  const st = useStyles();
  const value = text == null ? "" : String(text);
  const needle = query.trim().toLowerCase();
  if (!needle) return <Text style={style}>{value}</Text>;
  const parts: ReactNode[] = [];
  const lower = value.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(needle, from); at !== -1; at = lower.indexOf(needle, from)) {
    if (at > from) parts.push(value.slice(from, at));
    parts.push(<Text key={at} style={st.hit}>{value.slice(at, at + needle.length)}</Text>);
    from = at + needle.length;
  }
  if (from < value.length) parts.push(value.slice(from));
  return <Text style={style}>{parts}</Text>;
}

export function LabValues() {
  const colors = useColors();
  const st = useStyles();
  const labs = useQuery({ queryKey: ["lab-values"], queryFn: () => api.get<LabRow[]>("/study-tools/lab-values"), staleTime: 3_600_000 });
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("All");
  const rows = useMemo(() => labs.data || [], [labs.data]);
  const groups = useMemo(() => ["All", ...new Set(rows.map((r) => r.group))], [rows]);
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) => (group === "All" || r.group === group) &&
    [r.name, r.age_group, r.specimen, r.units].some((v) => (v || "").toLowerCase().includes(q)));
  const ordered = [...filtered].sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  const shownGroups = group === "All" ? groups.slice(1) : [group];

  return (
    <View style={{ flex: 1 }}>
      <View style={st.labTop}>
        <View style={st.search}>
          <Icon name="search" size={18} color={colors.subtle} />
          <TextInput style={st.searchInput} value={query} onChangeText={setQuery} placeholder="Search references" placeholderTextColor={colors.subtle}
            autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" accessibilityLabel="Search references" />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} keyboardShouldPersistTaps="handled">
          {groups.map((g) => <Chip key={g} label={g} on={group === g} onPress={() => setGroup(g)} />)}
        </ScrollView>
      </View>
      {labs.isLoading && !labs.data ? <Loading /> : labs.error && !labs.data ? (
        <ErrorBox message="Could not load reference values. Try again." onRetry={() => labs.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          {shownGroups.map((g) => {
            const groupRows = ordered.filter((r) => r.group === g);
            if (!groupRows.length) return null;
            // One line per test; its age-specific values stack underneath.
            const tests: { name: string; rows: LabRow[] }[] = [];
            for (const row of groupRows) {
              const last = tests[tests.length - 1];
              if (last && last.name === row.name) last.rows.push(row);
              else tests.push({ name: row.name, rows: [row] });
            }
            return (
              <View key={g} style={{ marginTop: 14 }}>
                <Text style={st.groupTitle}>{g}</Text>
                {tests.map((t) => (
                  <View key={t.name} style={st.test}>
                    <Hit text={t.name} query={query} style={st.testName} />
                    {t.rows[0].specimen ? <Hit text={t.rows[0].specimen} query={query} style={st.specimen} /> : null}
                    {t.rows.map((r) => (
                      <View key={r.id} style={st.ageLine}>
                        <Hit text={r.age_group} query={query} style={st.age} />
                        <Text style={st.range}>
                          {r.reference_range}
                          {r.units ? <Text style={st.units}>{"  "}<Hit text={r.units} query={query} style={st.units} /></Text> : null}
                        </Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            );
          })}
          {!ordered.length && rows.length ? <Text style={st.none}>Nothing matches “{query.trim()}”.</Text> : null}
        </ScrollView>
      )}
    </View>
  );
}

// --- calculator ---------------------------------------------------------------

const KEYS = ["AC", "(", ")", "⌫", "7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "-", "0", ".", "^", "+"];
// Each key by name, for the integrated tests (calc-7, calc-divide, …).
const KEY_IDS: Record<string, string> = { AC: "clear", "(": "open", ")": "close", "⌫": "backspace", "÷": "divide", "×": "times", "-": "minus", ".": "point", "^": "power", "+": "plus" };

export function Calculator() {
  const colors = useColors();
  const st = useStyles();
  const [expression, setExpression] = useState("");
  const [error, setError] = useState("");
  const evaluate = () => {
    try {
      setExpression(showResult(calculate(expression)));
      setError("");
    } catch (e: any) { setError(e.message); }
  };
  const press = (key: string) => {
    tap();
    setError("");
    setExpression((v) => (key === "AC" ? "" : key === "⌫" ? v.slice(0, -1) : (v + key).slice(0, 300)));
  };
  return (
    <View style={{ padding: 16, gap: 12 }}>
      <View style={st.display} accessibilityLabel="Calculation" accessibilityLiveRegion="polite">
        <Text style={[st.displayText, !expression && { color: colors.subtle }]} numberOfLines={2} adjustsFontSizeToFit>{expression || "0"}</Text>
      </View>
      {error ? <Text style={st.calcError} accessibilityRole="alert">{error}</Text> : null}
      <View style={st.keys}>
        {KEYS.map((key) => (
          <Pressable key={key} testID={`calc-${KEY_IDS[key] || key}`} onPress={() => press(key)} style={({ pressed }) => [st.key, /[÷×^()+-]/.test(key) && key.length === 1 && st.keyOp, (key === "AC" || key === "⌫") && st.keyClear, pressed && { opacity: 0.6 }]}
            accessibilityRole="button" accessibilityLabel={key === "⌫" ? "Backspace" : key === "AC" ? "Clear calculator" : key}>
            <Text style={[st.keyText, /[÷×^()+-]/.test(key) && key.length === 1 && { color: colors.primary }]}>{key}</Text>
          </Pressable>
        ))}
      </View>
      <Button kind="primary" label="=" onPress={evaluate} testID="calc-equals" />
    </View>
  );
}

// --- feedback on a question ---------------------------------------------------

type Report = { id: number; message: string; status: string; reply?: string | null; created_at?: string };

const day = (value?: string) => (value ? new Date(value).toLocaleDateString(undefined, { day: "2-digit", month: "short" }) : "");

/** Telling an educator something is wrong with a question, and what was
 * already sent about it, with any reply (the website's FeedbackForm). */
export function QuestionFeedback({ questionId }: { questionId: number }) {
  const colors = useColors();
  const st = useStyles();
  const mine = useQuery({ queryKey: ["feedback-mine", questionId], queryFn: () => api.get<Report[]>(`/feedback/questions/${questionId}/mine`) });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/feedback/questions/${questionId}`, { message: message.trim() });
      setSent(true);
      setMessage("");
      mine.refetch();
    } catch (e: any) {
      setError(e.message || "Could not send that");
    } finally { setBusy(false); }
  };

  const history = (mine.data || []).length ? (
    <View style={{ gap: 10 }}>
      {(mine.data || []).map((r) => (
        <View key={r.id} style={st.report}>
          <View style={st.reportHead}>
            <Text style={st.reportWhen}>You reported this {day(r.created_at)}</Text>
            <Text style={[st.tag, r.status === "resolved" && st.tagDone]}>{r.status}</Text>
          </View>
          <Text style={st.reportText}>{r.message}</Text>
          {r.reply ? <Text style={st.reportText}><Text style={{ fontWeight: "800" }}>Reply: </Text>{r.reply}</Text>
            : <Text style={st.waiting}>Waiting on an educator.</Text>}
        </View>
      ))}
    </View>
  ) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      {history}
      {sent ? (
        <Text style={st.sent} accessibilityRole="alert">Sent. An educator will see it against question #{questionId}.</Text>
      ) : (
        <>
          <Text style={st.label}>What is wrong with this question?</Text>
          <TextInput style={st.box} value={message} onChangeText={setMessage} multiline textAlignVertical="top"
            placeholder="A wrong answer key, a typo, an outdated guideline…" placeholderTextColor={colors.subtle} accessibilityLabel="What is wrong with this question?" testID="feedback-box" />
          <LengthHint text={message} max={FEEDBACK_MAX} />
          <View style={st.foot}>
            <Text style={st.qid}>Question #{questionId}</Text>
            <Button small kind="primary" label="Send feedback" busy={busy} disabled={message.trim().length < 3 || tooLong(message, FEEDBACK_MAX)} onPress={send} />
          </View>
          {error ? <Text style={st.calcError} accessibilityRole="alert">{error}</Text> : null}
        </>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  labTop: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12 },
  searchInput: { flex: 1, height: 42, color: colors.text, fontSize: 15.5 },
  hit: { backgroundColor: colors.hitBg, color: colors.text },
  groupTitle: { color: colors.muted, fontSize: 13, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6 },
  test: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 3 },
  testName: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  specimen: { color: colors.subtle, fontSize: 13 },
  ageLine: { flexDirection: "row", gap: 10, alignItems: "baseline", marginTop: 2 },
  age: { color: colors.muted, fontSize: 14, width: 118 },
  range: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  units: { color: colors.muted, fontSize: 13.5, fontWeight: "500" },
  none: { color: colors.muted, fontSize: 15, marginTop: 20, textAlign: "center" },
  display: { minHeight: 76, borderRadius: 14, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, justifyContent: "center" },
  displayText: { color: colors.text, fontSize: 30, fontWeight: "700", textAlign: "right", fontVariant: ["tabular-nums"] },
  calcError: { color: colors.danger, fontSize: 14.5 },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  key: { width: "23%", flexGrow: 1, height: 54, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  keyOp: { backgroundColor: colors.primarySoft, borderColor: colors.primaryBd },
  keyClear: { backgroundColor: colors.fill },
  keyText: { color: colors.text, fontSize: 21, fontWeight: "700" },
  report: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6, backgroundColor: colors.bg },
  reportHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  reportWhen: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  tag: { color: colors.warnFg, backgroundColor: colors.warnBg, fontSize: 12, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden", textTransform: "capitalize" },
  tagDone: { color: colors.correctFg, backgroundColor: colors.correctBg },
  reportText: { color: colors.text, fontSize: 15, lineHeight: 21 },
  waiting: { color: colors.muted, fontSize: 14, fontStyle: "italic" },
  sent: { color: colors.correctFg, backgroundColor: colors.correctBg, borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 21, overflow: "hidden" },
  label: { color: colors.text, fontSize: 15.5, fontWeight: "800" },
  box: { minHeight: 110, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, fontSize: 15.5, color: colors.text },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  qid: { color: colors.muted, fontSize: 13.5, fontWeight: "600" },
}));
