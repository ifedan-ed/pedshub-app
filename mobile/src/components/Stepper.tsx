// A number with − and + either side, which can also be typed: question
// counts, minutes, cards a day.
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { makeStyles } from "@/lib/theme";
import { tap } from "./ui";

/** A number with − and + either side, which can also be typed. */
export function Stepper({ value, min, max, step, label, onChange }: { value: number; min: number; max: number; step: number; label: string; onChange: (v: number) => void }) {
  const st = useStyles();
  const [typed, setTyped] = useState<string | null>(null);
  const digits = String(max).length;
  // Each number counts as it is typed: an iPhone's number pad has no return
  // key, so a button pressed with it still up (Create test) read the count
  // before the field had let go, and the number typed was lost.
  const type = (text: string) => {
    const clean = text.replace(/\D/g, "").slice(0, digits);
    setTyped(clean);
    const v = parseInt(clean, 10);
    if (!Number.isNaN(v) && v >= min) onChange(Math.min(max, v));
  };
  const settle = () => {
    if (typed == null) return;
    const v = parseInt(typed, 10);
    if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)));
    setTyped(null);
  };
  // − and + move in steps, from a number typed in between them to the next step.
  const down = () => { tap(); onChange(Math.max(min, value % step ? value - (value % step) : value - step)); };
  const up = () => { tap(); onChange(Math.min(max, value - (value % step) + step)); };
  return (
    <View style={st.stepper}>
      <Pressable style={st.step} onPress={down} disabled={value <= min} accessibilityLabel={`Fewer: ${label}`}><Text style={[st.stepText, value <= min && { opacity: 0.35 }]}>−</Text></Pressable>
      <TextInput style={st.stepValue} value={typed ?? String(value)} onChangeText={type}
        onBlur={settle} onSubmitEditing={settle} keyboardType="number-pad" returnKeyType="done" selectTextOnFocus maxLength={digits} accessibilityLabel={label} />
      <Pressable style={st.step} onPress={up} disabled={value >= max} accessibilityLabel={`More: ${label}`}><Text style={[st.stepText, value >= max && { opacity: 0.35 }]}>+</Text></Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  stepper: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  step: { width: 52, height: 48, alignItems: "center", justifyContent: "center" },
  stepText: { color: colors.primary, fontSize: 24, fontWeight: "700" },
  stepValue: { minWidth: 64, paddingHorizontal: 6, height: 48, padding: 0, textAlign: "center", color: colors.text, fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"], borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
}));
