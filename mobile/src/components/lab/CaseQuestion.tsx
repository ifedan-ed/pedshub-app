// One single-best-answer question of a bedside case, in the app's question
// look (the study screens' correct and wrong colours): a tap answers it, the
// correct choice and a wrong one chosen are marked, and the reasoning opens
// under the choices. An answer stands once given. The marking is the
// website's (cases.ts markOf). The stem and the reasoning are selectable
// (components/ReadingText); the choices are buttons, and are not.
import { Pressable, StyleSheet, Text, View } from "react-native";
import { markOf, type CaseQuestion as Q } from "@lab/cardiology/cases";

import { ReadingText } from "@/components/ReadingText";
import { tap } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";

const LETTERS = "ABCDE";

export function CaseQuestion({ q, n, chosen, onChoose }: { q: Q; n: number; chosen: number | undefined; onChoose: (choice: number) => void }) {
  const colors = useColors();
  const st = useStyles();
  const answered = chosen !== undefined;
  return (
    <View style={st.card}>
      <ReadingText selectable style={st.stem}>{n}. {q.stem}</ReadingText>
      <View style={{ gap: 8 }} accessibilityLabel={`Question ${n}`} testID={`case-q-${n}`}>
        {q.choices.map((choice, i) => {
          const mark = markOf(q, chosen, i);
          return (
            <Pressable key={i} disabled={answered} onPress={() => { tap(); onChoose(i); }}
              style={({ pressed }) => [st.option, mark === "correct" && st.correct, mark === "wrong" && st.wrong, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityState={{ disabled: answered, selected: chosen === i }}>
              <Text style={[st.letter, mark === "correct" && { color: colors.correctFg }, mark === "wrong" && { color: colors.wrongFg }]}>{LETTERS[i]}</Text>
              <Text style={st.choice}>{choice}</Text>
              {mark === "correct" ? <Text style={[st.status, { color: colors.correctFg }]}>Correct</Text> : null}
              {mark === "wrong" ? <Text style={[st.status, { color: colors.wrongFg }]}>Wrong</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {answered ? <View style={st.expl} accessibilityLiveRegion="polite"><ReadingText selectable style={st.explText}>{q.explanation}</ReadingText></View> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 12 },
  stem: { color: colors.text, fontSize: 16, lineHeight: 23, fontWeight: "600" },
  option: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  correct: { backgroundColor: colors.correctBg, borderColor: colors.correctBd },
  wrong: { backgroundColor: colors.wrongBg, borderColor: colors.wrongBd },
  letter: { width: 22, color: colors.muted, fontSize: 15, fontWeight: "800" },
  choice: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  status: { fontSize: 13, fontWeight: "700" },
  expl: { backgroundColor: colors.explBg, borderLeftWidth: 3, borderLeftColor: colors.explBd, borderRadius: 8, padding: 12 },
  explText: { color: colors.text, fontSize: 15, lineHeight: 22 },
}));
