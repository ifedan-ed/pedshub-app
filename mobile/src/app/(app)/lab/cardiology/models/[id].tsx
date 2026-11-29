// Change one thing and watch, as the website's
// /lab/cardiology/models/<id>?heart=<lesion>: one slider model over one of
// the hearts it drives (its bindings; without a heart, the first). The heart
// opens at its binding's start, so the first frame is the printed figure.
// The maths is the website's models.ts; each change evaluates the model,
// applies the binding and redraws the heart (lib/lab/hooks useModelRun).
import { useMemo } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { findEntry } from "@lab/cardiology/explorer";
import { bindingFor, boundLesions, startInputs } from "@lab/cardiology/models";
import { ALL_LAYERS } from "@lab/heart";

import { HeartDrawing } from "@/components/lab/HeartDrawing";
import { LabFrame } from "@/components/lab/LabFrame";
import { LabError, LinkList, useLabStyles } from "@/components/lab/LabParts";
import { LabPicker } from "@/components/lab/LabPicker";
import { ModelCurve } from "@/components/lab/ModelCurve";
import { ModelControls, ModelDetails, ModelReadouts } from "@/components/lab/ModelParts";
import { useKit, useLabThemes, useModelRun } from "@/lib/lab/hooks";
import { explorerHref } from "@/lib/lab/links";

const NONE: readonly string[] = [];

export default function ModelScreen() {
  const lab = useLabStyles();
  const { id, heart: asked } = useLocalSearchParams<{ id: string; heart?: string }>();
  const { value: kit, failed } = useKit();
  const { heart: theme } = useLabThemes();
  const model = kit ? kit.models.models.find((m) => m.id === id) || null : null;
  const hearts = useMemo(() => (model ? boundLesions(model) : []), [model]);
  const heart = model ? asked || hearts[0] : null;
  const binding = model && heart ? bindingFor(model, heart) : null;
  const start = useMemo(() => (model && binding ? startInputs(model, binding) : null), [model, binding]);
  const { inputs, setInputs, result } = useModelRun({ kit, model, binding, start, key: model && binding ? `${model.id}|${heart}` : null });
  const heartTitle = (n: string) => kit?.lesions[n]?.title || n;
  const listed = kit && result?.bound ? findEntry(kit.groups, result.bound.name) : null;

  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit && !model ? <LabError message={`No model called “${id}”.`} /> : null}
      {model && heart && !binding ? <LabError message={`This model does not drive ${heartTitle(heart)}.`} /> : null}
      {result?.error ? <LabError message={`This model could not be drawn: ${result.error.message}`} /> : null}
      {model && hearts.length > 1 ? (
        <LabPicker title="Heart" current={binding ? heart : null} rows={hearts.map((n) => ({ key: n, label: heartTitle(n) }))}
          onPick={(n) => router.replace(`/lab/cardiology/models/${model.id}?heart=${encodeURIComponent(n)}` as Href)} testID="model-heart-picker" />
      ) : null}
      {model && binding && inputs && result?.drawing ? (
        <>
          <View style={{ gap: 2 }}>
            <Text style={lab.title}>{model.title}</Text>
            <Text style={lab.meta}>{result.drawing.title}</Text>
          </View>
          <View style={lab.figure}>
            <HeartDrawing drawing={result.drawing} theme={theme} layers={ALL_LAYERS} keep={NONE} />
          </View>
          <ModelReadouts model={model} bound={result.bound} />
          <ModelControls model={model} binding={binding} inputs={inputs} setInputs={setInputs} start={start!} />
          {model.curve ? <ModelCurve model={model} inputs={inputs} theme={theme} /> : null}
          {listed ? <LinkList items={[{ key: "open", label: "Open in the explorer", href: explorerHref(result.bound.name) }]} /> : null}
          <ModelDetails file={kit!.models} model={model} inputs={inputs} values={result.values} />
        </>
      ) : null}
    </LabFrame>
  );
}
