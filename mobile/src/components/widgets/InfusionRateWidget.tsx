// A PICU infusion pump reads in mL/h; the order is written in mcg/kg/min.
// Between them sits only the drug's concentration and the child's weight —
// this widget is that arithmetic, worked both directions. Ported from the
// website's InfusionRateWidget (InfusionRateWidget.jsx, since deleted) onto
// react-native-svg-free controls (no plot — this one is all sliders and
// numbers). rateFromDose, doseFromRate, concentrationOf, clamp, PRESETS,
// WEIGHT, CUSTOM_CONC and RATE are infusionRateModel.js (src/shared/widgets,
// which the website runs too); fmt is this widget's own formatting
// (./infusionRateMath).
//
// Every slider has a typed box beside it: a thumb cannot set 0.4 kg or
// 3.7 mcg/mL precisely on a slider, and a pump check needs the exact number.
//
// Placed as `![caption](/widgets/infusion-rate)`.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { TextStyle, ViewStyle } from "react-native";

import { clamp, concentrationOf, CUSTOM_CONC, doseFromRate, PRESETS, RATE, rateFromDose, WEIGHT } from "@/shared/widgets/infusionRateModel";
import { alpha, makeStyles, widgetType } from "@/lib/theme";
import { RangeSlider } from "./RangeSlider";
import { fmt } from "./infusionRateMath";
import { webNumberBox, webNumberText, webOnly, webPreset, webPresetGroup } from "./webOnly";

/** A typed number beside a slider. It keeps its own text while the reader
 * is typing (so "0." or an empty box is allowed on the way to a number),
 * passes every valid in-range value up at once, and on leaving the box
 * clamps what is there into range and shows the value actually in use. In a
 * browser it is the site's <input type="number"> again: a spin button with
 * its limits, stepped by the up and down arrows, taking no letters
 * (webNumberBox, webNumberText). */
function NumberBox({ value, min, max, step, onChange, label }: {
  value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string;
}) {
  const st = useStyles();
  const [text, setText] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  const [editing, setEditing] = useState(false);
  // The box shows the committed value whenever it changes from outside
  // (a preset switch, say) and the reader isn't mid-edit — adjusted during
  // render (React's documented escape hatch for this), not in an effect,
  // the way RangeSlider and DerivativePlotterWidget's own lastRange avoid
  // a ref mutation during render: the lint rules here (and the React
  // Compiler) treat setState-in-an-effect as a bug.
  if (!editing && value !== lastValue) {
    setLastValue(value);
    setText(String(value));
  }
  const typedText = (v: string) => {
    setText(v);
    const n = Number(v.replace(",", "."));
    if (v !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n);
  };
  return (
    <TextInput
      style={[st.numBox, webOnly(numBoxOnTheWeb)]}
      keyboardType="decimal-pad"
      value={text}
      accessibilityLabel={label}
      onFocus={() => setEditing(true)}
      onChangeText={(typed) => typedText(webNumberText(typed))}
      {...webNumberBox(text, { min, max, step }, typedText)}
      onBlur={() => {
        setEditing(false);
        const n = Number(text.replace(",", "."));
        const next = text === "" || !Number.isFinite(n) ? value : clamp(n, min, max);
        onChange(next);
        setText(String(next));
      }}
    />
  );
}

export function InfusionRateWidget({ caption }: { caption?: string }) {
  const st = useStyles();
  const [mode, setMode] = useState<"dose" | "rate">("dose"); // "dose" -> find the rate; "rate" -> find the dose
  const [presetIndex, setPresetIndex] = useState(0);
  const [customConc, setCustomConc] = useState(100);
  // Defaults are the article's worked example: norepinephrine 0.1 mcg/kg/min
  // for a 12 kg child at 4 mcg/mL, which is 18 mL/h.
  const [weightKg, setWeightKg] = useState(12);
  const [dose, setDose] = useState(PRESETS[0].dose.start);
  const [rate, setRate] = useState(18);

  const preset = PRESETS[presetIndex];
  const range = preset.dose;
  const isCustom = preset.perKg == null && preset.concentration == null;
  const concentration = isCustom ? customConc : concentrationOf(preset, weightKg);

  const choosePreset = (i: number) => {
    setPresetIndex(i);
    // Each drug has its own dose scale; start inside it rather than carrying
    // a catecholamine dose over to dopamine, or the other way round.
    setDose(PRESETS[i].dose.start);
  };

  const result = useMemo(() => {
    if (mode === "dose") return rateFromDose({ dose, weightKg, concentration });
    return doseFromRate({ rate, weightKg, concentration });
  }, [mode, dose, rate, weightKg, concentration]);

  return (
    <View style={st.widget} accessibilityRole="none" accessibilityLabel={caption || "Infusion rate calculator"}>
      <Text style={st.title}>mcg/kg/min ↔ mL/h</Text>

      <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Drug" {...webPresetGroup}>
        {PRESETS.map((p, i) => (
          <Pressable
            key={p.name}
            onPress={() => choosePreset(i)}
            style={[st.preset, i === presetIndex && st.presetOn, presetWrapsOnTheWeb]}
            accessibilityRole="radio"
            accessibilityState={{ selected: i === presetIndex }}
            {...webPreset(i === presetIndex)}
          >
            <Text style={[st.presetText, i === presetIndex && st.presetTextOn, presetTextWrapsOnTheWeb]}>{p.name}</Text>
          </Pressable>
        ))}
      </View>

      {preset.historical ? (
        <Text style={st.warn}>
          Historical method: every child gets a different bag strength, which is why most units
          now use the fixed standard concentrations above.
        </Text>
      ) : null}
      {isCustom ? (
        <Text style={st.warn} {...webOnly({ role: "note" as const })}>
          Custom is for a drug dosed in mcg/kg/min only. Do not use this tool for vasopressin
          (units/kg/min) or dexmedetomidine (mcg/kg/h): the answer would be wrong.
        </Text>
      ) : null}

      <View style={st.controls}>
        <View style={st.control}>
          <View style={st.controlHead}>
            <Text style={st.controlLabel}>Concentration{isCustom ? " (mcg/mL)" : ""}</Text>
            {!isCustom ? <Text style={st.output}>{fmt(concentration, 0)} mcg/mL{preset.mix ? ` (${preset.mix})` : ""}</Text> : null}
          </View>
          {isCustom ? (
            <View style={st.row}>
              <View style={[st.sliderFlex, webOnly(sliderBesideABox)]}>
                <RangeSlider label="" valueLabel="" name="Concentration slider" value={clamp(customConc, CUSTOM_CONC.sliderMin, CUSTOM_CONC.sliderMax)}
                  min={CUSTOM_CONC.sliderMin} max={CUSTOM_CONC.sliderMax} step={1} onChange={setCustomConc} />
              </View>
              <NumberBox label="Concentration in mcg/mL" value={customConc}
                min={CUSTOM_CONC.min} max={CUSTOM_CONC.max} step={CUSTOM_CONC.step} onChange={setCustomConc} />
            </View>
          ) : null}
        </View>

        <View style={st.control}>
          <View style={st.controlHead}><Text style={st.controlLabel}>Weight (kg)</Text></View>
          <View style={st.row}>
            <View style={[st.sliderFlex, webOnly(sliderBesideABox)]}>
              <RangeSlider label="" valueLabel="" name="Weight slider" value={clamp(weightKg, WEIGHT.min, WEIGHT.sliderMax)}
                min={WEIGHT.min} max={WEIGHT.sliderMax} step={WEIGHT.step} onChange={setWeightKg} />
            </View>
            <NumberBox label="Weight in kg" value={weightKg} min={WEIGHT.min} max={WEIGHT.max} step={WEIGHT.step} onChange={setWeightKg} />
          </View>
        </View>

        <View style={st.presets} accessibilityRole="radiogroup" accessibilityLabel="Which way to work the sum" {...webPresetGroup}>
          <Pressable onPress={() => setMode("dose")} style={[st.preset, mode === "dose" && st.presetOn]}
            accessibilityRole="radio" accessibilityState={{ selected: mode === "dose" }} {...webPreset(mode === "dose")}>
            <Text style={[st.presetText, mode === "dose" && st.presetTextOn]}>Dose → rate</Text>
          </Pressable>
          <Pressable onPress={() => setMode("rate")} style={[st.preset, mode === "rate" && st.presetOn]}
            accessibilityRole="radio" accessibilityState={{ selected: mode === "rate" }} {...webPreset(mode === "rate")}>
            <Text style={[st.presetText, mode === "rate" && st.presetTextOn]}>Rate → dose</Text>
          </Pressable>
        </View>

        {mode === "dose" ? (
          <View style={st.control}>
            <View style={st.controlHead}>
              <Text style={st.controlLabel}>Dose ordered (mcg/kg/min)</Text>
              <Text style={st.output}>{range.min}–{range.max}</Text>
            </View>
            <View style={st.row}>
              <View style={[st.sliderFlex, webOnly(sliderBesideABox)]}>
                <RangeSlider label="" valueLabel="" name="Dose slider" value={clamp(dose, range.min, range.max)}
                  min={range.min} max={range.max} step={range.step} onChange={setDose} />
              </View>
              <NumberBox key={presetIndex} label="Dose in mcg/kg/min" value={dose} min={range.min} max={range.max} step={range.step} onChange={setDose} />
            </View>
          </View>
        ) : (
          <View style={st.control}>
            <View style={st.controlHead}><Text style={st.controlLabel}>Rate on the pump (mL/h)</Text></View>
            <View style={st.row}>
              <View style={[st.sliderFlex, webOnly(sliderBesideABox)]}>
                <RangeSlider label="" valueLabel="" name="Rate slider" value={clamp(rate, RATE.min, RATE.sliderMax)}
                  min={RATE.min} max={RATE.sliderMax} step={RATE.step} onChange={setRate} />
              </View>
              <NumberBox label="Rate in mL/h" value={rate} min={RATE.min} max={RATE.max} step={RATE.step} onChange={setRate} />
            </View>
          </View>
        )}
      </View>

      <View style={st.readout} accessibilityLiveRegion="polite">
        {mode === "dose" ? (
          <Text style={[st.read, st.readOut]}>Pump rate = {fmt(result, 2)} mL/h</Text>
        ) : (
          <Text style={[st.read, st.readOut]}>Dose delivered = {fmt(result, 3)} mcg/kg/min</Text>
        )}
      </View>

      <Text style={st.note}>
        rate (mL/h) = dose (mcg/kg/min) × weight (kg) × 60 ÷ concentration (mcg/mL). A standardised
        concentration is what makes this arithmetic safe to do at the bedside: the same drug is always
        the same mL/h for the same dose and weight, on every pump in the unit.
      </Text>
      {caption ? <Text style={st.caption}>{caption}</Text> : null}
    </View>
  );
}

// Web only: the typed box as the website's own (.aw-num) — wide enough for
// "10000" at the site's 1rem, and a thumb's height (44 px) on a touch screen.
// An em width has no meaning on a phone, hence the cast.
const numBoxOnTheWeb = { width: "6.5em", minHeight: 44 } as unknown as TextStyle;

// Web only: a drug's button is never wider than the card, and its name wraps
// inside it, as the site's own buttons did. Otherwise, on a 320-px window,
// "Dopamine / dobutamine — rule of 6 (historical)" ran 20 px past the card
// and was cut off. The phone keeps its own layout.
const presetWrapsOnTheWeb = webOnly({ maxWidth: "100%", flexShrink: 1 } as ViewStyle);
const presetTextWrapsOnTheWeb = webOnly({ flexShrink: 1 } as TextStyle);

// Web only: the slider's box lays its one child, the slider, out in a row.
// RangeSlider sizes itself for a row of controls (flexBasis 150); in this
// box's default column that basis is a height, and left 150 px of empty
// space under each slider.
const sliderBesideABox = { flexDirection: "row" } as const;

const useStyles = makeStyles((colors) => StyleSheet.create({
  widget: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card, padding: 14, gap: 10 },
  title: { ...widgetType.title, color: colors.text },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: { paddingHorizontal: 10, paddingVertical: 6, minHeight: 32, borderRadius: 999, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  presetOn: { borderColor: colors.primary },
  presetText: { ...widgetType.choice, color: colors.text },
  presetTextOn: { color: colors.primary, fontWeight: "600" },
  warn: { ...widgetType.warn, color: colors.text, backgroundColor: alpha(colors.accent, 0.13), padding: 6, borderRadius: 6 },
  controls: { gap: 10 },
  control: { gap: 4 },
  controlHead: { flexDirection: "row", justifyContent: "space-between" },
  controlLabel: { ...widgetType.label, color: colors.muted },
  output: { ...widgetType.label, color: colors.text, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  sliderFlex: { flex: 1 },
  numBox: { width: 72, ...widgetType.number, padding: 8, minHeight: 36, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text, textAlign: "right" },
  readout: { gap: 4 },
  read: { ...widgetType.read, color: colors.text, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 },
  readOut: { color: colors.accent, fontWeight: "600" },
  note: { ...widgetType.note, color: colors.muted },
  caption: { ...widgetType.note, color: colors.text },
}));
