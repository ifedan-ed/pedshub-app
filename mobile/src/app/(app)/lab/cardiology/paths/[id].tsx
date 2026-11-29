// A stage path (fetus to Fontan and the others in lab/operations.json), one
// stage at a time, as the website's /lab/cardiology/paths/<id>?stage=<n>
// &heart=<lesion>: n counted from 1; heart picks one of the alternatives the
// data offers at that stage (Norwood with a shunt, with a Sano conduit, or
// the hybrid) and must be one of them. Each stage links to the operations of
// the path whose steps draw it, and opens in the explorer where it is listed.
import { useMemo } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { findEntry } from "@lab/cardiology/explorer";
import { changesAt, findPath, operationsAt, pathStages } from "@lab/cardiology/operations";
import { ALL_LAYERS } from "@lab/heart";

import { ChangeList } from "@/components/lab/Changes";
import { HeartDrawing } from "@/components/lab/HeartDrawing";
import { LabFrame } from "@/components/lab/LabFrame";
import { ChipRow, LabChip, LabError, LabHeading, LinkList, StepNav, useLabStyles } from "@/components/lab/LabParts";
import { builtHeart, resolvedLesion } from "@/lib/lab/built";
import { useKit, useLabThemes } from "@/lib/lab/hooks";
import { articleHref, explorerHref, operationHref } from "@/lib/lab/links";
import { useColors } from "@/lib/theme";

const NONE: readonly string[] = [];

/** The 0-based stage for "?stage=" (the website's rule), or null when it is not one of them. */
function stageIndex(count: number, raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return 0;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= count ? n - 1 : null;
}

export default function PathScreen() {
  const colors = useColors();
  const lab = useLabStyles();
  const { id, stage: rawStage, heart: asked } = useLocalSearchParams<{ id: string; stage?: string; heart?: string }>();
  const { value: kit, failed } = useKit();
  const { heart: theme } = useLabThemes();
  const path = kit ? findPath(kit.operations, id) : null;
  const stages = useMemo(() => (path ? pathStages(path) : []), [path]);
  const index = path ? stageIndex(stages.length, rawStage) : null;
  const stage = index !== null ? stages[index] : null;
  const heart = stage ? asked || stage.lesion : null;
  const badHeart = !!stage && !!asked && ![stage.lesion, ...stage.choices].includes(asked);
  const title = (name: string) => kit?.lesions[name]?.title || name;

  const view = useMemo(() => {
    if (!kit || !heart || badHeart || index === null) return null;
    try {
      // The stage before, as this path draws it, for what the numbers did.
      const before = index > 0 ? resolvedLesion(kit, stages[index - 1].lesion) : null;
      const lesion = resolvedLesion(kit, heart);
      return { drawing: builtHeart(kit, heart), changes: before ? changesAt([before, lesion], 1) : [], error: null as Error | null };
    } catch (error) {
      return { drawing: null, changes: [], error: error as Error };
    }
  }, [kit, heart, badHeart, index, stages]);

  const go = (i: number) => router.setParams({ stage: String(i + 1), heart: undefined });
  const choose = (name: string) => router.setParams({ stage: String(index! + 1), heart: name === stage!.lesion ? undefined : name });
  const ops = kit && path && heart ? operationsAt(kit.operations, path, heart) : [];
  const allOps = kit && path ? path.operations.map((o) => kit.operations.operations.find((x) => x.id === o)!) : [];

  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit && !path ? <LabError message={`No stage path called “${id}”.`} /> : null}
      {path && index === null ? <LabError message={`${path.title} has no stage ${rawStage}.`} /> : null}
      {badHeart ? <LabError message={`“${asked}” is not a choice at this stage.`} /> : null}
      {view?.error ? <LabError message={`This stage could not be drawn: ${view.error.message}`} /> : null}
      {path && view?.drawing && stage && heart ? (
        <>
          <Text style={lab.title}>{path.title}</Text>
          <View style={lab.figure}>
            <HeartDrawing drawing={view.drawing} theme={theme} layers={ALL_LAYERS} keep={NONE} />
          </View>
          <StepNav index={index!} count={stages.length} onGo={go} label="Stages" />
          <View style={lab.card} accessibilityLiveRegion="polite" testID="path-stage">
            <Text style={lab.meta}>Stage {index! + 1} of {stages.length}</Text>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: "800" }}>{view.drawing.title}</Text>
            {stage.choices.length ? (
              <ChipRow label="Choices at this stage">
                {stage.choices.map((n) => <LabChip key={n} label={title(n)} on={n === heart} onPress={() => choose(n)} />)}
              </ChipRow>
            ) : null}
            <ChangeList changes={view.changes} />
          </View>
          {/* An intermediate heart (steps/...) is not in the explorer's list. */}
          {findEntry(kit!.groups, heart) ? <LinkList items={[{ key: "open", label: "Open in the explorer", href: explorerHref(heart) }]} /> : null}
          {ops.length ? (<><LabHeading>Operations</LabHeading><LinkList label="Operations at this stage" items={ops.map((o) => ({ key: o.id, label: o.title, href: operationHref(o.id) }))} /></>) : null}
          <LabHeading>Stages</LabHeading>
          <LinkList label="All stages" push={false}
            items={stages.map((s, i) => ({ key: s.lesion, label: `${i + 1}. ${title(s.lesion)}`, href: `/lab/cardiology/paths/${path.id}?stage=${i + 1}`, current: i === index }))} />
          <LabHeading>On this path</LabHeading>
          <LinkList label="Operations on this path" items={allOps.map((o) => ({ key: o.id, label: o.title, href: operationHref(o.id) }))} />
          {kit!.articleTitles[String(path.article)] ? (
            <LinkList items={[{ key: "article", label: kit!.articleTitles[String(path.article)], href: articleHref(path.article) }]} />
          ) : null}
        </>
      ) : null}
    </LabFrame>
  );
}
