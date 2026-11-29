// One operation, step by step, as the website's
// /lab/cardiology/operations/<id>?step=<n> (n counted from 1): each step's
// heart from the lesion or step file the data names, what the step is about
// (its focus) in full colour and the rest faded, the numbers that changed,
// the saturations before and after, and its stage paths, models and related
// operations. A step the kit cannot draw shows the static figure it names;
// one with neither says it has no drawing. The logic is the website's
// operations.ts; this screen only lays it out.
//
// Each heart is built once per kit (steps that share a file share one
// drawing), so moving between steps redraws only what changed.
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  KIND_TITLES, changesAt, findOperation, pathsThrough, saturationsBeforeAfter, stepIndex,
} from "@lab/cardiology/operations";
import { ALL_LAYERS } from "@lab/heart";

import { BeforeAfterTable, ChangeList } from "@/components/lab/Changes";
import { HeartDrawing } from "@/components/lab/HeartDrawing";
import { LabFrame } from "@/components/lab/LabFrame";
import { ChipRow, LabError, LabHeading, LinkList, StepNav, useLabStyles } from "@/components/lab/LabParts";
import { StaticFigure } from "@/components/lab/StaticFigure";
import { stepHeart, stepLesions, type StepHeart } from "@/lib/lab/built";
import { useKit, useLabThemes } from "@/lib/lab/hooks";
import { articleHref, modelHref, operationHref, pathHref } from "@/lib/lab/links";
import { makeStyles, useColors } from "@/lib/theme";

export default function OperationScreen() {
  const colors = useColors();
  const lab = useLabStyles();
  const st = useStyles();
  const { id, step: rawStep } = useLocalSearchParams<{ id: string; step?: string }>();
  const { value: kit, failed } = useKit();
  const { heart: theme } = useLabThemes();
  const op = kit ? findOperation(kit.operations, id) : null;
  const index = op ? stepIndex(op, rawStep ?? null) : null;
  const step = op && index !== null ? op.steps[index] : null;

  // Each heart is built once per kit and each step's view once (lib/lab/built.ts).
  const resolved = op && kit ? stepLesions(kit, op) : null;
  let view: (StepHeart & { error: null }) | { drawing: null; focus: []; keep: []; error: Error } | null = null;
  if (step && kit) {
    try {
      view = { ...stepHeart(kit, step), error: null };
    } catch (error) {
      view = { drawing: null, focus: [], keep: [], error: error as Error };
    }
  }
  const changes = resolved && index !== null ? changesAt(resolved, index) : [];
  const beforeAfter = resolved ? saturationsBeforeAfter(resolved) : [];
  const fig = step?.figure && kit ? kit.figures[step.figure] : null;
  const go = (i: number) => router.setParams({ step: String(i + 1) });

  const paths = kit && op ? pathsThrough(kit.operations, op.id) : [];
  const models = kit && op ? (op.related.models || []).map((m) => kit.models.models.find((x) => x.id === m)!) : [];
  const related = kit && op ? (op.related.operations || []).map((o) => findOperation(kit.operations, o)!) : [];

  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit && !op ? <LabError message={`No operation called “${id}”.`} /> : null}
      {op && index === null ? <LabError message={`${op.title} has no step ${rawStep}.`} /> : null}
      {view?.error ? <LabError message={`This step could not be drawn: ${view.error.message}`} /> : null}
      {op && step && view && !view.error ? (
        <>
          <View style={{ gap: 2 }}>
            <Text style={lab.title}>{op.title}</Text>
            <Text style={lab.meta}>{KIND_TITLES[op.kind]}</Text>
          </View>
          {view.drawing ? (
            <View style={lab.figure}>
              <HeartDrawing drawing={view.drawing} theme={theme} layers={ALL_LAYERS} keep={view.keep} />
            </View>
          ) : null}
          {fig ? <StaticFigure fig={fig} theme={theme} caption={fig.title} /> : null}
          {/* A step with neither a heart nor a figure: the text carries it. */}
          {!view.drawing && !fig ? <Text style={[lab.small, { textAlign: "center" }]}>No drawing for this step</Text> : null}
          <StepNav index={index!} count={op.steps.length} onGo={go} label="Steps" />

          <View style={lab.card} accessibilityLiveRegion="polite" testID="op-step">
            <Text style={lab.meta}>Step {index! + 1} of {op.steps.length}</Text>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: "800" }}>{step.title}</Text>
            <Text style={lab.body}>{step.text}</Text>
            {view.focus.length ? (
              <ChipRow label="This step">
                {view.focus.map((p) => <Text key={p.id} style={st.chip}>{p.title}</Text>)}
              </ChipRow>
            ) : null}
            <ChangeList changes={changes} />
          </View>

          <BeforeAfterTable rows={beforeAfter} />

          <LabHeading>Steps</LabHeading>
          <LinkList label="All steps" push={false}
            items={op.steps.map((s, i) => ({ key: String(i), label: `${i + 1}. ${s.title}`, href: operationHref(op.id, i + 1), current: i === index }))} />
          {paths.length ? (<><LabHeading>Stage paths</LabHeading><LinkList label="Stage paths" items={paths.map((p) => ({ key: p.id, label: p.title, href: pathHref(p.id) }))} /></>) : null}
          {models.length ? (<><LabHeading>Models</LabHeading><LinkList label="Models" items={models.map((m) => ({ key: m.id, label: m.title, href: modelHref(m, step.lesion) }))} /></>) : null}
          {related.length ? (<><LabHeading>Related</LabHeading><LinkList label="Related operations" items={related.map((o) => ({ key: o.id, label: o.title, href: operationHref(o.id) }))} /></>) : null}
          {kit!.articleTitles[String(op.article)] ? (
            <LinkList items={[{ key: "article", label: kit!.articleTitles[String(op.article)], href: articleHref(op.article) }]} />
          ) : null}
        </>
      ) : null}
    </LabFrame>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  // A focus part's name: a quiet tag, not a control.
  chip: { color: colors.text, fontSize: 13.5, fontWeight: "600", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.fill, overflow: "hidden" },
}));
