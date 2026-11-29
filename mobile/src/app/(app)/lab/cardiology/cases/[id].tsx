// One step of a bedside case, as the website's
// /lab/cardiology/cases/<id>?step=<n> (n counted from 1): the prompt, the
// picture (components/lab/CasePicture) and the questions, marked as they
// are answered with the reasoning shown. The picture is unnamed until every
// question of the step is answered (cases.ts `revealed`); the case's
// articles are linked once the whole case is done.
//
// Progress lives in this screen only: the answers are held for the case in
// view and are gone on leaving it. Nothing is sent to the server. The ECG
// data is loaded only for a case with an ECG step.
import { useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { choose, findCase, revealed as isRevealed, score, stateKind, stepIndex, type Answers } from "@lab/cardiology/cases";

import { CaseQuestion } from "@/components/lab/CaseQuestion";
import { CasePicture } from "@/components/lab/CasePicture";
import { LabFrame } from "@/components/lab/LabFrame";
import { LabError, LabHeading, LinkList, StepNav, useLabStyles } from "@/components/lab/LabParts";
import { useCases, useEcgs, useKit, useLabThemes } from "@/lib/lab/hooks";
import { articleHref } from "@/lib/lab/links";
// The case's articles are linked below once it is done; its summary reads plain.
import { plainWikiText } from "@/lib/crossRefs";

export default function CaseScreen() {
  const lab = useLabStyles();
  const { id, step: rawStep } = useLocalSearchParams<{ id: string; step?: string }>();
  const { value: kit, failed: kitFailed } = useKit();
  const { value: cases, failed: casesFailed } = useCases();
  const themes = useLabThemes();
  const c = cases ? findCase(cases, id) : null;
  const index = c ? stepIndex(c, rawStep ?? null) : null;
  const step = c && index !== null ? c.steps[index] : null;
  const needsEcgs = !!c && c.steps.some((s) => stateKind(s.state) === "ecg");
  const { value: ecgs, failed: ecgFailed } = useEcgs(needsEcgs);

  // The answers belong to the case in view; another case starts empty.
  const [held, setHeld] = useState<{ id: string | null; answers: Answers }>({ id: null, answers: {} });
  const answers = held.id === id ? held.answers : {};
  const answer = (q: number, ch: number) => setHeld((cur) => ({ id, answers: choose(cur.id === id ? cur.answers : {}, index!, q, ch) }));

  const loading = !kit || !cases || (needsEcgs && !ecgs && !ecgFailed);
  const shown = c && step ? isRevealed(c, index!, answers) : false;
  const sc = c ? score(c, answers) : null;
  const ecg = step && stateKind(step.state) === "ecg" && ecgs ? ecgs.get((step.state as { ecg: string }).ecg) ?? null : null;
  const go = (i: number) => router.setParams({ step: String(i + 1) });

  return (
    <LabFrame title="Cardiology lab" loading={loading} failed={kitFailed || casesFailed || ecgFailed}>
      {!loading && !c ? <LabError message={`No case called “${id}”.`} /> : null}
      {!loading && c && index === null ? <LabError message={`${c.title} has no step ${rawStep}.`} /> : null}
      {!loading && step && stateKind(step.state) === "ecg" && !ecg ? <LabError message={`No ECG called “${(step.state as { ecg: string }).ecg}”.`} /> : null}
      {!loading && c && step && (stateKind(step.state) !== "ecg" || ecg) ? (
        <CasePicture key={`${c.id}|${index}`} kit={kit!} state={step.state} ecg={ecg} revealed={shown}
          theme={themes.heart} ecgTheme={themes.ecg} stepKey={`${c.id}|${index}`}
          render={({ stage, side }) => (
            <>
              <View style={{ gap: 2 }}>
                <Text style={lab.title}>{c.title}</Text>
                <Text style={lab.meta} testID="case-score">Step {index! + 1} of {c.steps.length} · {sc!.correct} / {sc!.total} correct</Text>
              </View>
              <View style={lab.card}>
                <Text style={{ fontSize: 17, fontWeight: "800", color: lab.title.color }}>{step.title}</Text>
                {index === 0 ? <Text style={lab.small}>{plainWikiText(c.summary)}</Text> : null}
                <Text style={lab.body}>{step.prompt}</Text>
              </View>
              {stage}
              <StepNav index={index!} count={c.steps.length} onGo={go} label="Steps" />
              {side}
              <View style={{ gap: 10 }} accessibilityLabel="Questions">
                {step.questions.map((q, j) => (
                  <CaseQuestion key={j} q={q} n={j + 1} chosen={answers[index!]?.[j]} onChoose={(ch) => answer(j, ch)} />
                ))}
              </View>
              {sc!.answered === sc!.total ? (
                <>
                  <LabHeading>Reading</LabHeading>
                  <LinkList label="Reading" items={c.articles.map((a) => ({ key: String(a), label: kit!.articleTitles[String(a)], href: articleHref(a) }))} />
                </>
              ) : null}
            </>
          )} />
      ) : null}
    </LabFrame>
  );
}
