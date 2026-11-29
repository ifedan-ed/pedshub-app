// One practice exercise, as the website's PracticeView: the stem, the trace
// with calipers, the questions in reading order and the diagnosis on
// request. A measured question is marked against the data's accept range;
// the others show their answer on request; either way the working follows
// and the data's own marks are drawn on the rhythm strip. The rules (caliper
// taps, the marks, how an answer reads back) are @lab/ecglab/view and
// @lab/ecg's practice.ts, shared with the website.
//
// Calipers: tap one point, then another; a third tap starts again. The
// round handles at the top can be dragged. Every row shares one time axis,
// so they read the same in any lead.
import { memo, useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { caliperReading, caliperValue, grade, gradeEach, parseAnswer, twelveLead, type EcgTheme, type Question } from "@lab/ecg";
import type { Exercise } from "@lab/ecglab/data";
import {
  NO_CALIPERS, acceptText, answerText, boxesOf, caliperSpan, caliperTap, fillIndex, freshAnswer, givenText, isMeasured, markShapes, unitText, withUnit,
  type AnswerState, type Calipers,
} from "@lab/ecglab/view";

import { tap } from "@/components/ui";
import { caliperNodes, markNodes } from "@/lib/lab/ecgDrawing";
import { makeStyles, useColors } from "@/lib/theme";
import { EcgNodes, EcgPaper } from "./EcgPaper";
import { useLabStyles } from "./LabParts";

// The worked answer's colour on each paper (the website's markColour.worked).
const WORKED = { light: "#1d8a4e", dark: "#4cc47f" } as const;

function QuestionImpl({ q, n, calipersMs, state, onChange }: {
  q: Question; n: number; calipersMs: number | null; state: AnswerState; onChange: (id: string, s: AnswerState) => void;
}) {
  const colors = useColors();
  const lab = useLabStyles();
  const st = useStyles();
  const list = Array.isArray(q.answer);
  const boxes = boxesOf(q);
  const measured = isMeasured(q);
  const fromCalipers = measured && calipersMs !== null ? caliperValue(q, calipersMs) : null;
  const texts = state.texts.length === boxes ? state.texts : Array<string>(boxes).fill("");
  const values = texts.map(parseAnswer);
  const ready = values.every((v) => v !== null);
  const set = (s: AnswerState) => onChange(q.id, s);
  const check = () => set({ ...state, texts, result: grade(q, list ? (values as number[]) : (values[0] as number)), each: list ? gradeEach(q, values as number[]) : null, open: true });
  const use = () => { const i = fillIndex(texts); set({ ...state, texts: texts.map((t, k) => (k === i ? String(fromCalipers) : t)) }); };
  const given = givenText(q, { ...state, texts });
  const accept = acceptText(q);
  return (
    <View style={[st.q, state.result === "right" && st.qRight, state.result === "wrong" && st.qWrong]} testID={`q-${q.id}`}>
      <Text style={lab.body}>{n}. {q.prompt}</Text>
      {measured && !state.open ? (
        <View style={st.form}>
          {texts.map((t, i) => (
            <TextInput key={i} value={t} inputMode="decimal" keyboardType="decimal-pad" style={st.input} returnKeyType="done"
              accessibilityLabel={list ? `${q.prompt} ${i + 1}` : q.prompt} placeholderTextColor={colors.subtle}
              onChangeText={(v) => set({ ...state, texts: texts.map((x, k) => (k === i ? v : x)) })}
              onSubmitEditing={() => { if (ready) check(); }} />
          ))}
          <Text style={st.unit}>{unitText(q)}</Text>
          {fromCalipers !== null ? <Btn label={`Use ${fromCalipers}`} onPress={use} /> : null}
          <Btn label="Check" primary disabled={!ready} onPress={check} />
        </View>
      ) : null}
      {!measured && !state.open ? <View style={st.form}><Btn label="Answer" onPress={() => set({ ...state, open: true })} /></View> : null}
      {state.open ? (
        <View style={st.answer} accessibilityLiveRegion="polite">
          {state.result === "right" ? <Text style={[st.verdict, { color: colors.correctFg }]}>Right: {withUnit(given, q)}</Text> : null}
          {state.result === "wrong" ? <Text style={[st.verdict, { color: colors.wrongFg }]}>Not in range: {withUnit(given, q)}</Text> : null}
          <Text style={st.model}>{answerText(q)}{accept ? <Text style={lab.small}> ({accept})</Text> : null}</Text>
          <Text style={lab.small}>{q.working}</Text>
        </View>
      ) : null}
    </View>
  );
}
// Memoised: a caliper moving re-renders only the measured questions (the
// others are given no reading), never the trace.
const QuestionView = memo(QuestionImpl);

function Btn({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [st.btn, primary && st.btnPrimary, disabled && st.btnOff, pressed && { opacity: 0.85 }]}>
      <Text style={[st.btnText, primary && { color: colors.onFill }]}>{label}</Text>
    </Pressable>
  );
}

export function EcgPractice({ exercise, theme }: { exercise: Exercise; theme: EcgTheme }) {
  const lab = useLabStyles();
  const st = useStyles();
  const drawing = useMemo(() => twelveLead(exercise.ecg), [exercise]);
  // The state belongs to the exercise in view: another one starts clean.
  const [held, setHeld] = useState<{ id: string; calipers: Calipers; answers: Record<string, AnswerState>; diagnosis: boolean }>(
    { id: exercise.id, calipers: NO_CALIPERS, answers: {}, diagnosis: false });
  const state = held.id === exercise.id ? held : { id: exercise.id, calipers: NO_CALIPERS, answers: {}, diagnosis: false };
  const update = useCallback((f: (s: typeof state) => typeof state) => setHeld((cur) => f(cur.id === exercise.id ? cur : { id: exercise.id, calipers: NO_CALIPERS, answers: {}, diagnosis: false })), [exercise.id]);
  const { calipers, answers } = state;

  const span = caliperSpan(calipers);
  const reading = span === null ? null : caliperReading(span);
  const marks = useMemo(() => exercise.questions.filter((q) => answers[q.id]?.open && q.measure).flatMap((q) => q.measure!), [exercise, answers]);
  const shapes = useMemo(() => markShapes(drawing, marks), [drawing, marks]);
  const worked = theme.name === "dark" ? WORKED.dark : WORKED.light;
  const onChange = useCallback((id: string, s: AnswerState) => update((cur) => ({ ...cur, answers: { ...cur.answers, [id]: s } })), [update]);

  return (
    <View style={{ gap: 12 }} testID="ecg-practice">
      <Text style={lab.body}>{exercise.stem}</Text>
      <EcgPaper drawing={drawing} theme={theme} label={exercise.ecg.title}
        overlay={(pt) => <EcgNodes nodes={[...markNodes(shapes, worked, pt), ...caliperNodes(drawing, calipers, theme.mark, pt)]} />}
        onTap={(tau) => update((cur) => ({ ...cur, calipers: caliperTap(cur.calipers, tau) }))}
        ends={calipers} onEnd={(end, tau) => update((cur) => ({ ...cur, calipers: { ...cur.calipers, [end]: tau } }))} />
      <View style={st.bar} accessibilityLiveRegion="polite">
        <Text style={st.reading} testID="caliper-reading">
          {reading ? `${reading.ms} ms · ${reading.squares} small squares · ${reading.rate}/min` : calipers.a !== null ? "Tap the second point" : "Calipers: tap two points"}
        </Text>
        {calipers.a !== null ? <Btn label="Clear" onPress={() => update((cur) => ({ ...cur, calipers: NO_CALIPERS }))} /> : null}
      </View>
      {exercise.questions.map((q, i) => (
        <QuestionView key={q.id} q={q} n={i + 1} calipersMs={span !== null && isMeasured(q) ? Math.abs(span) : null} state={answers[q.id] || FRESH} onChange={onChange} />
      ))}
      {!state.diagnosis ? (
        <View style={{ flexDirection: "row" }}><Btn label="Diagnosis" onPress={() => update((cur) => ({ ...cur, diagnosis: true }))} /></View>
      ) : (
        <View style={lab.card} accessibilityLiveRegion="polite">
          <Text style={lab.title}>{exercise.diagnosis}</Text>
          <Text style={lab.body}>{exercise.model_answer}</Text>
          {exercise.note ? <Text style={lab.small}>{exercise.note}</Text> : null}
        </View>
      )}
    </View>
  );
}

// One untouched state for every unanswered question, so their memo holds.
const FRESH = freshAnswer();

const useStyles = makeStyles((colors) => StyleSheet.create({
  q: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 },
  qRight: { borderColor: colors.correctBd },
  qWrong: { borderColor: colors.wrongBd },
  form: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  input: { minWidth: 76, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, fontSize: 16, color: colors.text, backgroundColor: colors.field },
  unit: { color: colors.muted, fontSize: 15 },
  btn: { minHeight: 44, minWidth: 64, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnOff: { opacity: 0.5 },
  btnText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  answer: { gap: 6 },
  verdict: { fontSize: 15, fontWeight: "700" },
  model: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 },
  reading: { flex: 1, color: colors.text, fontSize: 14.5, fontVariant: ["tabular-nums"] },
}));
