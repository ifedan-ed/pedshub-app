// A slider model over a heart, in the pieces the model screen and a bedside
// case both use, as the website's ModelParts.jsx: the results (labelled as a
// teaching model's, or the model's own words when out of range), the
// controls and the closed block of equations and sources. Which inputs show,
// how a value reads and what an action does are the shared models.ts.
import { memo, useMemo } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  applyAction, controlKind, controls, inputText, presets, pyFormat, sameValue, usedInputs,
  type Bound, type Inputs, type Model, type ModelBinding, type ModelsFile, type Values,
} from "@lab/cardiology/models";

import { tap } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";
import { ChipRow, Closed, LabChip, useLabStyles } from "./LabParts";
import { LabSlider } from "./LabSlider";

export function ModelReadouts({ model, bound }: { model: Model; bound: Bound }) {
  const lab = useLabStyles();
  const st = useStyles();
  return (
    <View style={lab.card} accessibilityLabel="Results" testID="model-results">
      <Text style={st.badge}>Teaching model</Text>
      {bound.valid ? bound.readouts.map((r) => (
        <View key={r.label} style={st.readout}>
          <Text style={st.readKey}>{r.label}</Text>
          <Text style={st.readValue}>{r.text}</Text>
        </View>
      )) : (
        // valid_text is the data's own words for the state (collapse, shock,
        // a severe spell); every model with a valid_when has one.
        <Text style={st.out} accessibilityRole="alert" testID="model-out">{model.valid_text}</Text>
      )}
    </View>
  );
}

type SetInputs = (next: Inputs | ((cur: Inputs) => Inputs)) => void;

/** Presets, sliders and switches, actions and reset, for the inputs that move the heart in view. */
function ModelControlsImpl({ model, binding, inputs, setInputs, start }: {
  model: Model; binding: ModelBinding; inputs: Inputs; setInputs: SetInputs; start: Inputs;
}) {
  const colors = useColors();
  const st = useStyles();
  const used = useMemo(() => usedInputs(model, binding), [model, binding]);
  const shared = useMemo(() => presets(model).filter((p) => Object.keys(p.set).length > 1 && Object.keys(p.set).some((k) => used.has(k))), [model, used]);
  const sharedLabels = new Set(shared.map((p) => p.label));
  const set = (name: string, v: number) => setInputs((cur) => ({ ...cur, [name]: v }));
  return (
    <View style={st.controls} testID="model-controls">
      {shared.length ? (
        <View style={st.control}>
          <Text style={st.controlLabel}>Presets</Text>
          <ChipRow label="Presets">
            {shared.map((p) => (
              <LabChip key={p.label} label={p.label} on={Object.entries(p.set).every(([k, v]) => sameValue(inputs[k], v))}
                onPress={() => setInputs((cur) => ({ ...cur, ...p.set }))} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {controls(model).filter((i) => used.has(i.name)).map((input) => {
        const kind = controlKind(input);
        const v = inputs[input.name];
        if (kind === "switch") {
          return (
            <View key={input.name} style={st.control}>
              <ChipRow><LabChip label={input.label} on={v === 1} onPress={() => set(input.name, v === 1 ? 0 : 1)} /></ChipRow>
            </View>
          );
        }
        const own = Object.entries(input.presets || {}).filter(([label]) => !sharedLabels.has(label));
        return (
          <View key={input.name} style={st.control}>
            {kind === "slider" ? (
              <LabSlider label={input.label} value={v} min={input.min} max={input.max} step={input.step as number}
                valueText={`${inputText(input, v)} ${input.unit}`.trim()} onChange={(x) => set(input.name, x)} testID={`slider-${input.name}`} />
            ) : <Text style={st.controlLabel}>{input.label}</Text>}
            {own.length ? (
              <ChipRow label={`${input.label}: presets`}>
                {own.map(([label, pv]) => <LabChip key={label} label={label} on={sameValue(v, pv)} onPress={() => set(input.name, pv)} />)}
              </ChipRow>
            ) : null}
          </View>
        );
      })}

      {(model.actions || []).length ? (
        <View style={st.control}>
          <Text style={st.controlLabel}>Actions</Text>
          <View style={st.actions}>
            {model.actions!.map((a) => {
              // One that would leave an input's range is disabled, not clamped.
              const next = applyAction(model, inputs, a);
              return (
                <Pressable key={a.label} disabled={!next} onPress={() => { tap(); if (next) setInputs(next); }}
                  style={({ pressed }) => [st.action, !next && st.actionOff, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button" accessibilityState={{ disabled: !next }}>
                  <Text style={[st.actionText, !next && { color: colors.subtle }]}>{a.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <Pressable onPress={() => { tap(); setInputs(start); }} style={({ pressed }) => [st.reset, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <Text style={st.resetText}>Reset</Text>
      </Pressable>
    </View>
  );
}

export const ModelControls = memo(ModelControlsImpl);

/** The closed block: what the model teaches, its circuit, equations with their values, constants, assumptions, sources. */
export function ModelDetails({ file, model, inputs, values }: { file: ModelsFile; model: Model; inputs: Inputs; values: Values }) {
  const lab = useLabStyles();
  const st = useStyles();
  return (
    <Closed title="Equations and sources" testID="model-details">
      <Text style={lab.body}>{model.teaches}</Text>
      <Text style={lab.body}>{model.circuit}</Text>
      <Text style={st.h4}>Equations</Text>
      {model.equations.map((e, i) => (
        <View key={e.name} style={st.eq}>
          <Text style={st.code}>{i + 1}. {e.name} = {e.expr}{e.unit ? <Text style={lab.small}> ({e.unit})</Text> : null} <Text style={st.now}>{pyFormat("{0:.3f}", values[e.name])}</Text></Text>
          {e.text ? <Text style={lab.small}>{e.text}</Text> : null}
        </View>
      ))}
      <Text style={st.h4}>Constants</Text>
      {model.inputs.filter((i) => i.advanced).map((i) => (
        <Text key={i.name} style={lab.small}><Text style={st.code}>{i.name}</Text> {i.label}: {inputText(i, inputs[i.name])} {i.unit}</Text>
      ))}
      {model.actions_text ? <Text style={lab.small}>{model.actions_text}</Text> : null}
      <Text style={st.h4}>Assumptions</Text>
      {model.assumptions.map((a, i) => <Text key={i} style={lab.small}>• {a}</Text>)}
      {model.unsourced?.length ? (
        <>
          <Text style={st.h4}>No source</Text>
          {model.unsourced.map((u, i) => <Text key={i} style={lab.small}>• {u}</Text>)}
        </>
      ) : null}
      <Text style={st.h4}>Sources</Text>
      {model.sources.map((s) => <Text key={s} style={lab.small}>{file.sources[s]}</Text>)}
      <Text style={lab.small}>{file.units}</Text>
    </Closed>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  badge: { alignSelf: "flex-start", color: colors.warnFg, backgroundColor: colors.warnBg, fontSize: 12.5, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  readout: { flexDirection: "row", gap: 10, alignItems: "baseline" },
  readKey: { flex: 1, color: colors.muted, fontSize: 14.5 },
  readValue: { color: colors.text, fontSize: 15.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  out: { color: colors.wrongFg, fontSize: 15, lineHeight: 21 },
  controls: { gap: 12 },
  control: { gap: 6 },
  controlLabel: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // A long action wraps inside the screen rather than running off it.
  action: { maxWidth: "100%", minHeight: 44, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.card },
  actionOff: { borderColor: colors.border },
  actionText: { flexShrink: 1, color: colors.primary, fontSize: 14.5, fontWeight: "700" },
  reset: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  resetText: { color: colors.text, fontSize: 14.5, fontWeight: "600" },
  h4: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: 6 },
  eq: { gap: 2 },
  code: { color: colors.text, fontSize: 13.5, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) },
  now: { color: colors.primary, fontWeight: "700" },
}));
