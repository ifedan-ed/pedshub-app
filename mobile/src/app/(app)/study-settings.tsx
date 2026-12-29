// Study settings, as the website's page has them (frontend/src/pages/StudySettingsPage.jsx
// with components/study/ExamPanel, PresetsPanel and FsrsPanel): the exam date
// and its pace and ramp, the day's limits and steps, presets, and the
// scheduler with how much is being remembered and what each target costs.
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { KeyboardRoom, useFieldInView } from "@/components/KeyboardRoom";
import { ScreenHead } from "@/components/ScreenHead";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { Button, ErrorBox, Loading, tap, useToast } from "@/components/ui";
import * as DS from "@/lib/deckStudy";
import { dayName, examLabel, parseDay, todayIso } from "@/lib/examDate";
import { summary, type StudyConfig } from "@/lib/presets";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);

export default function StudySettings() {
  const colors = useColors();
  const qc = useQueryClient();
  // Anything that changes the settings shows in every panel.
  const changed = () => {
    qc.invalidateQueries({ queryKey: ["prefs"] });
    qc.invalidateQueries({ queryKey: ["presets"] });
    qc.invalidateQueries({ queryKey: ["fsrs"] });
    qc.invalidateQueries({ queryKey: ["exam-plan"] });
    qc.invalidateQueries({ queryKey: ["queue-summary"] });
  };
  const scroll = useRef<ScrollView>(null);
  const fieldInView = useFieldInView(scroll);
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Study settings" />
      <KeyboardRoom>
        <ScrollView ref={scroll} {...fieldInView} contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <ExamPanel onPrefsChanged={changed} />
          <Limits onSaved={changed} />
          <Presets onApplied={changed} />
          <Scheduler />
        </ScrollView>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.panel}>
      <Text style={st.h2}>{title}</Text>
      {children}
    </View>
  );
}

function ExamPanel({ onPrefsChanged }: { onPrefsChanged: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const exam = useQuery({ queryKey: ["exam-plan"], queryFn: DS.examPlan });
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const plan = exam.data;
  if (!plan) return exam.error ? <ErrorBox message={(exam.error as Error).message} onRetry={() => exam.refetch()} /> : null;

  const save = async (body: { exam_date?: string | null; ramp?: boolean }, done?: string) => {
    setBusy(true);
    try {
      qc.setQueryData(["exam-plan"], await DS.setExam(body));
      qc.invalidateQueries({ queryKey: ["queue-summary"] });
      if (done) toast(done);
    } catch (e: any) { toast(e.message || "Could not save the exam date", { error: true }); }
    setBusy(false);
  };
  const takePace = async () => {
    if (!plan.pace) return;
    setBusy(true);
    try {
      await DS.setPrefs({ new_per_day: plan.pace.per_day });
      qc.setQueryData(["exam-plan"], { ...plan, new_per_day: plan.pace.per_day });
      toast(`New cards a day: ${plan.pace.per_day}`);
      onPrefsChanged();
    } catch (e: any) { toast(e.message || "Could not change the daily limit", { error: true }); }
    setBusy(false);
  };
  const active = !!plan.exam_date && !plan.passed;

  return (
    <Panel title="Exam date">
      {plan.exam_date ? <Text style={[st.value, plan.passed && { color: colors.warnFg }]}>{examLabel(plan.exam_date)}{plan.passed ? " · passed" : ""}</Text> : null}
      <View style={st.row}>
        <Button small kind="primary" icon="clock" label={plan.exam_date ? "Change the date" : "Set exam date"} busy={busy} onPress={() => setPicking(true)} style={{ flex: 1 }} />
        {plan.exam_date ? <Button small label="Clear date" disabled={busy} onPress={() => save({ exam_date: null }, "Exam date cleared")} style={{ flex: 1 }} /> : null}
      </View>
      {active ? (
        <>
          {plan.pace ? (
            <View style={{ gap: 8 }}>
              <Text style={st.text}>{plan.unseen} unseen · about {plan.pace.per_day} new a day to finish by {dayName(plan.pace.finish_by.slice(0, 10))}</Text>
              {plan.pace.per_day === plan.new_per_day ? <Text style={st.hint}>Your daily limit already</Text>
                : <Button small label={`Set new cards a day to ${plan.pace.per_day} (now ${plan.new_per_day})`} disabled={busy} onPress={takePace} />}
            </View>
          ) : plan.unseen === 0 ? <Text style={st.hint}>Every card met</Text> : null}
          <View style={st.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={st.label}>Remember more as the exam nears</Text>
              <Text style={st.hint}>
                {pct(plan.desired_retention)} → {pct(Math.max(plan.desired_retention, plan.ramp_target))} over the last {plan.ramp_days} days
                {plan.ramp && plan.retention_today !== plan.desired_retention ? ` · today ${pct(plan.retention_today)}` : ""}
              </Text>
            </View>
            <Switch value={!!plan.ramp} disabled={busy} onValueChange={(v) => save({ ramp: v })} accessibilityLabel="Remember more as the exam nears"
              trackColor={{ true: colors.primary, false: colors.border }} />
          </View>
        </>
      ) : null}
      <DateSheet open={picking} value={plan.exam_date} onClose={() => setPicking(false)}
        onPick={(iso) => { setPicking(false); if (iso !== plan.exam_date) save({ exam_date: iso }, "Exam date saved"); }} />
    </Panel>
  );
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/** A month at a time; days before today can't be chosen (the server refuses them). */
function DateSheet({ open, value, onClose, onPick }: { open: boolean; value: string | null; onClose: () => void; onPick: (iso: string) => void }) {
  const colors = useColors();
  const st = useStyles();
  const today = todayIso();
  const start = parseDay(value) || parseDay(today)!;
  const [month, setMonth] = useState(() => new Date(start.getFullYear(), start.getMonth(), 1));
  const first = month.getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const iso = (d: number) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const shift = (n: number) => { tap(); setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); };
  const thisMonth = parseDay(today)!;
  const atStart = month.getFullYear() === thisMonth.getFullYear() && month.getMonth() === thisMonth.getMonth();
  return (
    <Sheet open={open} title="Exam date" onClose={onClose}>
      <View style={{ padding: 14, gap: 10 }}>
        <View style={st.monthHead}>
          <Pressable onPress={() => shift(-1)} disabled={atStart} style={[st.monthBtn, atStart && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Previous month"><Icon name="left" size={20} /></Pressable>
          <Text style={st.monthName}>{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</Text>
          <Pressable onPress={() => shift(1)} style={st.monthBtn} accessibilityRole="button" accessibilityLabel="Next month"><Icon name="right" size={20} /></Pressable>
        </View>
        <View style={st.grid}>
          {WEEKDAYS.map((d, i) => <Text key={`w${i}`} style={st.weekday}>{d}</Text>)}
          {cells.map((d, i) => {
            if (d == null) return <View key={`x${i}`} style={st.day} />;
            const day = iso(d);
            const past = day < today;
            const on = day === value;
            return (
              <Pressable key={day} disabled={past} onPress={() => { tap(); onPick(day); }} style={[st.day, on && st.dayOn]}
                accessibilityRole="button" accessibilityLabel={dayName(day)} accessibilityState={{ selected: on, disabled: past }}>
                <Text style={[st.dayText, past && { color: colors.subtle }, on && { color: colors.onFill }, day === today && !on && { color: colors.primary }]}>{d}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Sheet>
  );
}

type Form = StudyConfig & { learning_text: string; relearning_text: string };

function Limits({ onSaved }: { onSaved: () => void }) {
  const prefs = useQuery({ queryKey: ["prefs"], queryFn: DS.prefs });
  if (!prefs.data) return prefs.error ? <ErrorBox message={(prefs.error as Error).message} onRetry={() => prefs.refetch()} /> : <Loading />;
  // A fresh form whenever the server's settings change (a preset used, the exam pace taken).
  return <LimitsForm key={prefs.dataUpdatedAt} initial={prefs.data} onSaved={onSaved} />;
}

function LimitsForm({ initial, onSaved }: { initial: StudyConfig; onSaved: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => ({ ...initial, learning_text: DS.stepsText(initial.learning_steps), relearning_text: DS.stepsText(initial.relearning_steps) }));
  const [busy, setBusy] = useState(false);
  const set = (changes: Partial<Form>) => setForm({ ...form, ...changes });

  const save = async () => {
    const learning = DS.parseSteps(form.learning_text);
    const relearning = DS.parseSteps(form.relearning_text);
    if (learning.some(Number.isNaN) || relearning.some(Number.isNaN)) { toast('Write steps like "1m 10m" or "1h 1d"', { error: true }); return; }
    setBusy(true);
    try {
      await DS.setPrefs({
        desired_retention: Number(form.desired_retention), new_per_day: Number(form.new_per_day), reviews_per_day: Number(form.reviews_per_day),
        learning_steps: learning, relearning_steps: relearning, maximum_interval: Number(form.maximum_interval), bury_siblings: !!form.bury_siblings,
      });
      toast("Saved");
      onSaved();
    } catch (e: any) { toast(e.message || "Could not save your settings", { error: true }); }
    setBusy(false);
  };
  const retention = Math.round(Number(form.desired_retention) * 100);

  return (
    <Panel title="Daily limits">
      <View style={st.field}>
        <Text style={st.label}>How much you want to remember</Text>
        <Stepper value={retention} min={70} max={99} step={1} label="Desired retention, percent" onChange={(v) => set({ desired_retention: v / 100 })} />
      </View>
      <View style={st.field}>
        <Text style={st.label}>New cards a day</Text>
        <Stepper value={Number(form.new_per_day)} min={0} max={9999} step={5} label="New cards a day" onChange={(v) => set({ new_per_day: v })} />
      </View>
      <View style={st.field}>
        <Text style={st.label}>Most reviews a day</Text>
        <Stepper value={Number(form.reviews_per_day)} min={0} max={9999} step={50} label="Most reviews a day" onChange={(v) => set({ reviews_per_day: v })} />
      </View>
      <View style={st.field}>
        <Text style={st.label}>Learning steps</Text>
        <TextInput style={st.input} value={form.learning_text} onChangeText={(t) => set({ learning_text: t })} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Learning steps" />
      </View>
      <View style={st.field}>
        <Text style={st.label}>Relearning steps</Text>
        <TextInput style={st.input} value={form.relearning_text} onChangeText={(t) => set({ relearning_text: t })} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Relearning steps" />
      </View>
      <View style={st.field}>
        <Text style={st.label}>Longest gap (days)</Text>
        <Stepper value={Number(form.maximum_interval)} min={1} max={36500} step={30} label="Longest gap in days" onChange={(v) => set({ maximum_interval: v })} />
      </View>
      <View style={st.switchRow}>
        <Text style={[st.label, { flex: 1 }]}>Keep a card&apos;s other side or blanks for tomorrow</Text>
        <Switch value={!!form.bury_siblings} onValueChange={(v) => { tap(); set({ bury_siblings: v }); }} accessibilityLabel="Bury siblings"
          trackColor={{ true: colors.primary, false: colors.border }} />
      </View>
      <Button kind="primary" label="Save settings" busy={busy} onPress={save} />
    </Panel>
  );
}

function Presets({ onApplied }: { onApplied: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const data = useQuery({ queryKey: ["presets"], queryFn: DS.presets });
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<number | null>(null);
  if (!data.data) return data.error ? <ErrorBox message={(data.error as Error).message} onRetry={() => data.refetch()} /> : null;
  const apply = async (id: number, label: string) => {
    try { await DS.applyPreset(id); toast(`Your settings are now “${label}”`); onApplied(); } catch (e: any) { toast(e.message || "Could not use that preset", { error: true }); }
  };
  const save = async () => {
    try { await DS.savePreset(name.trim()); setName(""); toast("Saved as a preset"); qc.invalidateQueries({ queryKey: ["presets"] }); } catch (e: any) { toast(e.message || "Could not save the preset", { error: true }); }
  };
  const remove = async (id: number) => {
    setConfirm(null);
    try { await DS.deletePreset(id); qc.invalidateQueries({ queryKey: ["presets"] }); qc.invalidateQueries({ queryKey: ["decks-mine"] }); } catch (e: any) { toast(e.message || "Could not delete it", { error: true }); }
  };
  return (
    <Panel title="Presets">
      {data.data.presets.map((p) => (
        <View key={p.id} style={st.preset}>
          <Text style={st.label}>{p.name}{p.mine ? <Text style={st.tag}>{"  "}yours</Text> : null}</Text>
          {p.description ? <Text style={st.hint}>{p.description}</Text> : null}
          <Text style={st.hint}>{summary(p.config)}</Text>
          {confirm === p.id ? (
            <View style={st.row}>
              <Button small kind="danger" label="Delete" onPress={() => remove(p.id)} style={{ flex: 1 }} />
              <Button small label="Cancel" onPress={() => setConfirm(null)} style={{ flex: 1 }} />
            </View>
          ) : (
            <View style={st.row}>
              <Button small label="Use for everything" onPress={() => apply(p.id, p.name)} style={{ flex: 1 }} />
              {p.mine ? <Button small kind="danger" icon="trash" label="Delete" onPress={() => setConfirm(p.id)} /> : null}
            </View>
          )}
        </View>
      ))}
      <View style={st.field}>
        <Text style={st.label}>Save your current settings as</Text>
        <TextInput style={st.input} value={name} onChangeText={setName} placeholder="e.g. Night shifts" placeholderTextColor={colors.subtle} accessibilityLabel="Preset name" />
        <Button small label="Save preset" disabled={!name.trim()} onPress={save} />
      </View>
    </Panel>
  );
}

const PERIODS: [string, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["year", "Last year"]];
const DONE = new Set(["completed", "failed", "cancelled"]);
const OUTCOMES: Record<string, string> = {
  updated: "Your own parameters are in use.",
  kept: "Your current parameters already fit best; nothing changed.",
  not_enough: "Not enough reviews yet.",
  reset: "Back on the default parameters.",
};

function Scheduler() {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["fsrs"], queryFn: DS.fsrs });
  const [jobId, setJobId] = useState<string | null>(null);
  // An optimise run, followed until it stops.
  const job = useQuery({
    queryKey: ["fsrs-job", jobId], queryFn: () => DS.job(jobId as string), enabled: !!jobId,
    refetchInterval: (q) => (DONE.has(q.state.data?.status || "") ? false : 1500),
  });
  const running = !!jobId && !DONE.has(job.data?.status || "");
  const told = useRef<string | null>(null);
  useEffect(() => {
    const body = job.data;
    if (!jobId || !body || !DONE.has(body.status) || told.current === jobId) return;
    told.current = jobId;
    if (body.status === "completed") toast(OUTCOMES[body.fsrs || ""] || "Done");
    else toast(body.error || "Optimising did not finish", { error: true });
    qc.invalidateQueries({ queryKey: ["fsrs"] });
  }, [job.data, jobId, qc, toast]);
  const s = status.data;
  if (!s) return status.error ? <ErrorBox message={(status.error as Error).message} onRetry={() => status.refetch()} /> : null;
  const optimise = async () => {
    try { setJobId((await DS.optimise()).job_id); } catch (e: any) { toast(e.message || "Could not start optimising", { error: true }); }
  };
  const reset = async () => {
    try { await DS.resetFsrs(); toast(OUTCOMES.reset); qc.invalidateQueries({ queryKey: ["fsrs"] }); } catch (e: any) { toast(e.message || "Could not reset", { error: true }); }
  };
  const last = s.last || {};
  const most = Math.max(1, ...(s.workload || []).map((w) => w.per_day));
  return (
    <Panel title="Your scheduler">
      <Text style={st.value}>{s.personal ? "Fitted to you" : "Default parameters"}</Text>
      <Text style={st.hint}>
        {s.enough ? `${s.reviews} reviews to learn from` : `${s.reviews} of ${s.needed} reviews needed`}
        {last.fitted_at ? ` · optimised ${new Date(last.fitted_at).toLocaleDateString()}` : ""}
        {last.outcome === "updated" && last.loss_before && last.loss_after ? ` · error ${last.loss_before.toFixed(3)} → ${last.loss_after.toFixed(3)}` : ""}
      </Text>
      {!s.enough ? <View style={st.meter} accessibilityRole="progressbar"><View style={[st.meterFill, { width: `${Math.min(1, s.reviews / (s.needed || 400)) * 100}%` }]} /></View> : null}
      <View style={st.row}>
        <Button small kind="primary" label={running ? (job.data?.steps?.at(-1)?.message || "Optimising…") : "Optimise"} busy={running} onPress={optimise} style={{ flex: 1 }} />
        {s.personal ? <Button small label="Use the defaults" disabled={running} onPress={reset} style={{ flex: 1 }} /> : null}
      </View>

      <Text style={st.h3}>How much you are remembering</Text>
      <View style={st.table}>
        <View style={[st.tr, st.thead]}>{["", "Young", "Mature", "All"].map((h, i) => <Text key={i} style={[st.td, i === 0 && st.tdFirst, st.th]}>{h}</Text>)}</View>
        {PERIODS.map(([key, label]) => {
          const row = s.retention?.[key];
          return (
            <View key={key} style={st.tr}>
              <Text style={[st.td, st.tdFirst, st.th]}>{label}</Text>
              <Text style={st.td}>{pct(row?.young)} <Text style={st.n}>({row?.young_count || 0})</Text></Text>
              <Text style={st.td}>{pct(row?.mature)} <Text style={st.n}>({row?.mature_count || 0})</Text></Text>
              <Text style={[st.td, { fontWeight: "800" }]}>{pct(row?.total)}</Text>
            </View>
          );
        })}
      </View>
      <Text style={st.hint}>Target {pct(s.desired_retention)}</Text>

      <Text style={st.h3}>Workload</Text>
      {(s.workload || []).map((w) => (
        <View key={w.retention} style={st.work}>
          <Text style={[st.workR, w.current && { color: colors.primary }]}>{pct(w.retention)}</Text>
          <View style={st.workBar}><View style={[st.workFill, { width: `${Math.min(100, (w.per_day / most) * 100)}%` }, w.current && { backgroundColor: colors.primary }]} /></View>
          <Text style={[st.workN, w.current && { color: colors.primary, fontWeight: "800" }]}>~{Math.round(w.per_day)}/day{w.current ? " · now" : ""}</Text>
        </View>
      ))}
    </Panel>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  panel: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 },
  h2: { color: colors.text, fontSize: 18, fontWeight: "800" },
  h3: { color: colors.text, fontSize: 15.5, fontWeight: "800", marginTop: 6 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700" },
  value: { color: colors.primary, fontSize: 15.5, fontWeight: "800" },
  text: { color: colors.text, fontSize: 14.5, lineHeight: 20 },
  hint: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  tag: { color: colors.subtle, fontSize: 12.5, fontWeight: "700" },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  field: { gap: 6 },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 15.5, color: colors.text, backgroundColor: colors.card },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  preset: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  meter: { height: 8, borderRadius: 4, backgroundColor: colors.bg, overflow: "hidden" },
  meterFill: { height: 8, backgroundColor: colors.primary },
  table: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  tr: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.border },
  thead: { backgroundColor: colors.faint, borderTopWidth: 0 },
  td: { flex: 1, paddingVertical: 7, paddingHorizontal: 6, color: colors.text, fontSize: 13.5, fontVariant: ["tabular-nums"] },
  tdFirst: { flex: 1.3 },
  th: { fontWeight: "700" },
  n: { color: colors.subtle, fontSize: 12 },
  work: { flexDirection: "row", alignItems: "center", gap: 8 },
  workR: { width: 40, color: colors.muted, fontWeight: "700", fontSize: 13.5, fontVariant: ["tabular-nums"] },
  workBar: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: "hidden" },
  workFill: { height: 10, backgroundColor: colors.subtle },
  workN: { width: 104, color: colors.muted, fontSize: 13, textAlign: "right" },
  monthHead: { flexDirection: "row", alignItems: "center" },
  monthBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  monthName: { flex: 1, textAlign: "center", color: colors.text, fontSize: 16.5, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: `${100 / 7}%`, textAlign: "center", color: colors.subtle, fontWeight: "700", fontSize: 12.5, paddingVertical: 4 },
  day: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  dayOn: { backgroundColor: colors.primary },
  dayText: { color: colors.text, fontSize: 15.5, fontWeight: "600" },
}));
