// What a bedside case's step may show about its picture, by the website's
// rule (cases.ts `revealed`, CasePicture.jsx): until every question of the
// step is answered, nothing that names the picture — the heart's or ECG's
// title and description, the heading, the explorer, article and model
// links, the model's closed block, the operation's name, the ECG facts and a
// static figure's title. The screens draw only what this returns, so the
// rule lives here once and the tests check it on every case.
import { NEUTRAL, stateKind, type CaseState } from "@lab/cardiology/cases";
import { findEntry } from "@lab/cardiology/explorer";
import type { Ecg } from "@lab/ecg";
import { facts } from "@lab/ecglab/browse";
import type { Drawing } from "@lab/heart";

import type { Kit } from "./kit";
import { articleHref, explorerHref, modelHref, operationHref } from "./links";

export interface CaseLink { label: string; href: string }

/** The named parts of a step's picture; each is null or empty until the step is answered. */
export interface CaseNames {
  /** The picture's heading: the heart's, the model's, the ECG's or the operation's title. */
  heading: string | null;
  /** Where the heading leads (the operation at this step), if anywhere. */
  headingHref: string | null;
  links: CaseLink[];
  /** The ECG's facts panel. */
  facts: [string, string][] | null;
  /** Whether the model's equations and sources may show. */
  details: boolean;
  /** A static figure's title under it. */
  caption: string | null;
}

const HIDDEN: CaseNames = Object.freeze({ heading: null, headingHref: null, links: [], facts: null, details: false, caption: null }) as CaseNames;

/**
 * The named parts for a state. `pictureTitle` is the drawn picture's own
 * title where the kind has one (a model's bound heart, which a binding may
 * retitle); `ecg` the step's ECG for an ECG state.
 */
export function caseNames(kit: Kit, state: CaseState, revealed: boolean, pictureTitle: string | null, ecg: Ecg | null): CaseNames {
  if (!revealed) return HIDDEN;
  switch (stateKind(state)) {
    case "lesion": {
      const name = (state as { lesion: string }).lesion;
      const entry = findEntry(kit.groups, name)?.entry;
      const links: CaseLink[] = [];
      if (entry) links.push({ label: "Open in the explorer", href: explorerHref(name) });
      if (entry?.article !== undefined) links.push({ label: kit.articleTitles[String(entry.article)], href: articleHref(entry.article) });
      return { ...HIDDEN, heading: pictureTitle, links };
    }
    case "model": {
      const s = state as { model: string; lesion: string };
      const model = kit.models.models.find((m) => m.id === s.model)!;
      return { ...HIDDEN, heading: model.title, links: [{ label: pictureTitle || s.lesion, href: modelHref(model, s.lesion) }], details: true };
    }
    case "ecg":
      return { ...HIDDEN, heading: ecg!.title, facts: facts(ecg!) };
    case "operation": {
      const s = state as { operation: string; step: number };
      const op = kit.operations.operations.find((o) => o.id === s.operation)!;
      const fig = op.steps[s.step].figure;
      return { ...HIDDEN, heading: op.title, headingHref: operationHref(op.id, s.step + 1), caption: fig ? kit.figures[fig].title : null };
    }
  }
}

/** A heart as the step may draw it: its own title and description once answered, the neutral ones before. */
export function shownDrawing(drawing: Drawing, revealed: boolean): Drawing {
  return revealed ? drawing : { ...drawing, ...NEUTRAL.heart };
}

/** An ECG as the step may draw it: titled "ECG" until answered (the drawer writes the title into the drawing). */
export function shownEcg(ecg: Ecg, revealed: boolean): Ecg {
  return revealed ? ecg : { ...ecg, title: NEUTRAL.ecg };
}

/** A static figure as the step may draw it: its title and description stand in neutral until answered. */
export function shownFigure<F extends { title: string; alt: string }>(fig: F, revealed: boolean): F {
  return revealed ? fig : { ...fig, ...NEUTRAL.heart };
}
