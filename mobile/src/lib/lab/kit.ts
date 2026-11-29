// The cardiology lab's data in the app: the website's own files
// (frontend/src/lab/cardiology/kit, copied in and checked by the website's
// sync-heart-kit.py), bundled through Metro (metro.config.js), never copied
// again. Everything the website's kit.ts holds: the geometry, the index, the
// article titles, every lesion, the operations' intermediate hearts
// (`steps/<name>`, as lab/operations.json names them) and static figures,
// the operations and the slider models. The cases and the ECG data are
// loaded on their own (lib/lab/cases.ts, @lab/ecglab/data), only by the
// screens that need them.
//
// Imported only with import() from the lab screens (useKit), so none of it
// is read (or, on the web build, fetched) until a lab opens. The website's
// kit.ts does the same with Vite's import.meta.glob; Metro's equivalent is
// require.context, which lists the folder when the bundle is made.
import type { Geometry, Lesion } from "@lab/heart";
import type { IndexGroup, StaticFigure } from "@lab/cardiology/kit";
import type { ModelsFile } from "@lab/cardiology/models";
import type { OperationsFile } from "@lab/cardiology/operations";
import geometryJson from "@lab/cardiology/kit/geometry.json";
import indexJson from "@lab/cardiology/kit/index.json";
import articlesJson from "@lab/cardiology/kit/articles.json";
import operationsJson from "@lab/cardiology/kit/operations.json";
import modelsJson from "@lab/cardiology/kit/models.json";

import { byStem, joinNames } from "./kitFiles";

// Literal paths: Metro reads require.context's arguments when it bundles.
const lesionFiles = require.context("../../../../frontend/src/lab/cardiology/kit/lesions", false, /\.json$/);
const stepFiles = require.context("../../../../frontend/src/lab/cardiology/kit/steps", false, /\.json$/);
const figureFiles = require.context("../../../../frontend/src/lab/cardiology/kit/figures", false, /\.json$/);

/** Lesions by the name the lab files use: the file stem, and steps/<stem> for an operation's intermediate heart. */
export const lesions: Readonly<Record<string, Lesion>> = joinNames(
  byStem(lesionFiles.keys(), (k) => lesionFiles(k) as Lesion),
  byStem(stepFiles.keys(), (k) => stepFiles(k) as Lesion),
  "steps/",
);
export const figures: Readonly<Record<string, StaticFigure>> = byStem(figureFiles.keys(), (k) => figureFiles(k) as StaticFigure);
export const geometry: Geometry = geometryJson;
export const groups: readonly IndexGroup[] = (indexJson as { groups: IndexGroup[] }).groups;
export const operations: OperationsFile = operationsJson as unknown as OperationsFile;
export const models: ModelsFile = modelsJson as unknown as ModelsFile;
/** Article titles by id, for the links back to the reading. */
export const articleTitles: Readonly<Record<string, string>> = (articlesJson as { titles: Record<string, string> }).titles;

/** The raw lesion by name, for resolveLesion. */
export const lesionSource = (name: string): Lesion | undefined => lesions[name];

export type Kit = {
  lesions: typeof lesions; figures: typeof figures; geometry: Geometry; groups: typeof groups;
  operations: OperationsFile; models: ModelsFile; articleTitles: typeof articleTitles; lesionSource: typeof lesionSource;
};
