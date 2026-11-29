// The picture of one step of a bedside case, as the website's
// CasePicture.jsx: a heart from the explorer, a slider model at the step's
// inputs (which the learner may move), an ECG, or a stage of an operation,
// each drawn by the lab's own parts. What it may name before the step is
// answered is lib/lab/casePicture.ts (caseNames, shownDrawing, shownEcg,
// shownFigure); this only draws what that allows.
//
// One component per kind, so the hooks a kind needs run only for it, and a
// step of another kind mounts a fresh one (the screen keys it by step). Each hands `render` its picture
// (stage) and what goes under it (side), so the screen lays every kind out
// the same way.
import { useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { NEUTRAL, modelStart, stateKind, type CaseState } from "@lab/cardiology/cases";
import { findOperation } from "@lab/cardiology/operations";
import { twelveLead, type Ecg, type EcgTheme } from "@lab/ecg";
import { ALL_LAYERS, type Theme } from "@lab/heart";

import { caseNames, shownDrawing, shownEcg, shownFigure, type CaseNames } from "@/lib/lab/casePicture";
import { builtHeart, stepHeart } from "@/lib/lab/built";
import { useModelRun } from "@/lib/lab/hooks";
import type { Kit } from "@/lib/lab/kit";
import { useColors } from "@/lib/theme";
import { EcgPaper } from "./EcgPaper";
import { HeartDrawing } from "./HeartDrawing";
import { Facts, LabError, LinkList, useLabStyles } from "./LabParts";
import { ModelCurve } from "./ModelCurve";
import { ModelControls, ModelDetails, ModelReadouts } from "./ModelParts";
import { StaticFigure } from "./StaticFigure";

const NONE: readonly string[] = [];

export interface PictureProps {
  kit: Kit;
  state: CaseState;
  ecg: Ecg | null;
  revealed: boolean;
  theme: Theme;
  ecgTheme: EcgTheme;
  stepKey: string;
  render: (parts: { stage: ReactNode; side: ReactNode }) => ReactNode;
}

/** The named parts, once the step allows them. */
function Named({ names }: { names: CaseNames }) {
  const lab = useLabStyles();
  if (!names.heading && !names.links.length && !names.facts) return null;
  return (
    <View style={{ gap: 8 }} testID="case-named">
      {names.heading && !names.headingHref ? <Text style={lab.title}>{names.heading}</Text> : null}
      {names.headingHref && names.heading ? <LinkList items={[{ key: "op", label: names.heading, href: names.headingHref }]} /> : null}
      {names.facts ? <Facts rows={names.facts} testID="case-facts" /> : null}
      {names.links.length ? <LinkList items={names.links.map((l) => ({ key: l.href, label: l.label, href: l.href }))} /> : null}
    </View>
  );
}

function LesionPicture({ kit, state, revealed, theme, render }: PictureProps) {
  const lab = useLabStyles();
  const name = (state as { lesion: string }).lesion;
  const drawing = useMemo(() => builtHeart(kit, name), [kit, name]);
  const shown = useMemo(() => shownDrawing(drawing, revealed), [drawing, revealed]);
  return <>{render({
    stage: <View style={lab.figure}><HeartDrawing drawing={shown} theme={theme} layers={ALL_LAYERS} keep={NONE} /></View>,
    side: <Named names={caseNames(kit, state, revealed, drawing.title, null)} />,
  })}</>;
}

function ModelPicture({ kit, state, revealed, theme, stepKey, render }: PictureProps) {
  const lab = useLabStyles();
  const s = state as { model: string; lesion: string; inputs: Record<string, number> };
  const model = kit.models.models.find((m) => m.id === s.model)!;
  const { binding, inputs: start } = useMemo(() => modelStart(model, s), [model, s]);
  const { inputs, setInputs, result } = useModelRun({ kit, model, binding, start, key: stepKey });
  const shown = useMemo(() => (result?.drawing ? shownDrawing(result.drawing, revealed) : null), [result, revealed]);
  if (!result || result.error || !shown || !inputs) {
    return <>{render({ stage: <LabError message={`This step could not be drawn: ${result?.error?.message ?? ""}`} />, side: null })}</>;
  }
  return <>{render({
    stage: <View style={lab.figure}><HeartDrawing drawing={shown} theme={theme} layers={ALL_LAYERS} keep={NONE} /></View>,
    side: (
      <>
        <Named names={caseNames(kit, state, revealed, result.drawing.title, null)} />
        <ModelReadouts model={model} bound={result.bound} />
        <ModelControls model={model} binding={binding} inputs={inputs} setInputs={setInputs} start={start} />
        {model.curve ? <ModelCurve model={model} inputs={inputs} theme={theme} /> : null}
        {revealed ? <ModelDetails file={kit.models} model={model} inputs={inputs} values={result.values} /> : null}
      </>
    ),
  })}</>;
}

function EcgPicture({ kit, state, ecg, revealed, ecgTheme, render }: PictureProps) {
  // The drawer writes the ECG's title into its drawing; until the step is
  // answered it is drawn from a copy titled only "ECG".
  const drawing = useMemo(() => twelveLead(shownEcg(ecg!, revealed)), [ecg, revealed]);
  return <>{render({
    stage: <EcgPaper drawing={drawing} theme={ecgTheme} label={revealed ? ecg!.title : NEUTRAL.ecg} />,
    side: <Named names={caseNames(kit, state, revealed, null, ecg)} />,
  })}</>;
}

function OperationPicture({ kit, state, revealed, theme, render }: PictureProps) {
  const colors = useColors();
  const lab = useLabStyles();
  const s = state as { operation: string; step: number };
  const op = findOperation(kit.operations, s.operation)!;
  const step = op.steps[s.step];
  const view = stepHeart(kit, step);
  const shown = useMemo(() => (view.drawing ? shownDrawing(view.drawing, revealed) : null), [view, revealed]);
  const fig = step.figure ? kit.figures[step.figure] : null;
  const shownFig = useMemo(() => (fig ? shownFigure(fig, revealed) : null), [fig, revealed]);
  const names = caseNames(kit, state, revealed, null, null);
  return <>{render({
    stage: (
      <>
        {shown ? <View style={lab.figure}><HeartDrawing drawing={shown} theme={theme} layers={ALL_LAYERS} keep={view.keep} /></View> : null}
        {shownFig ? <StaticFigure fig={shownFig} theme={theme} caption={names.caption} /> : null}
        {!view.drawing && !fig ? <Text style={[lab.small, { textAlign: "center" }]}>No drawing for this step</Text> : null}
      </>
    ),
    side: (
      <>
        <Named names={names} />
        <View style={lab.card} testID="case-op">
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>{step.title}</Text>
          <Text style={lab.body}>{step.text}</Text>
        </View>
      </>
    ),
  })}</>;
}

/** The picture of a state, drawn by its kind's own component. */
export function CasePicture(props: PictureProps) {
  switch (stateKind(props.state)) {
    case "lesion": return <LesionPicture {...props} />;
    case "model": return <ModelPicture {...props} />;
    case "ecg": return <EcgPicture {...props} />;
    case "operation": return <OperationPicture {...props} />;
  }
}
