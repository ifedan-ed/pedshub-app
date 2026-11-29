// The lab's addresses in the app, the website's where the app has the same
// screen (/lab/cardiology/operations/<id>?step=<n>, /lab/ecg/<section>/...).
// Two differ: a heart in the explorer is /lab/cardiology?heart=<name> (the
// website's /lab/cardiology/<name>; the app's explorer has always taken it
// as a parameter, and the sections' own folders take those addresses), and
// an article is the app's /article/<id>. Plain strings, so Node can test
// them; screens hand them to the router.
import { bindingFor, type Model } from "@lab/cardiology/models";

const q = (params: Record<string, string | number | undefined>) => {
  const pairs = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string | number][];
  return pairs.length ? `?${pairs.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")}` : "";
};

export const explorerHref = (lesion: string) => `/lab/cardiology${q({ heart: lesion })}`;
export const operationsHref = "/lab/cardiology/operations";
/** An operation at a step counted from 1 (none: its first). */
export const operationHref = (id: string, step?: number) => `/lab/cardiology/operations/${id}${q({ step })}`;
export const pathHref = (id: string) => `/lab/cardiology/paths/${id}`;
export const modelsHref = "/lab/cardiology/models";
export const casesHref = "/lab/cardiology/cases";
export const caseHref = (id: string) => `/lab/cardiology/cases/${id}`;
export const articleHref = (id: number | string) => `/article/${id}`;
export const ecgHref = (section: string, entry?: string, ecg?: string) =>
  ["/lab/ecg", section, entry, ecg].filter(Boolean).join("/");

/**
 * A slider model's address from a heart: with that heart when the model
 * drives it, else the model on its own first heart (the website's modelHref:
 * an operation's related model may not drive the heart of the step in view).
 */
export function modelHref(model: Model, lesion?: string | null): string {
  return lesion && bindingFor(model, lesion)
    ? `/lab/cardiology/models/${model.id}${q({ heart: lesion })}`
    : `/lab/cardiology/models/${model.id}`;
}

/** The lab's sections, in the website's order (LabShell's SECTIONS), and which addresses belong to each. */
export const SECTIONS: readonly { href: string; label: string; match: RegExp }[] = [
  { href: "/lab/cardiology", label: "Hearts", match: /^\/lab\/cardiology\/?$/ },
  { href: operationsHref, label: "Operations", match: /^\/lab\/cardiology\/(operations|paths)(\/|$)/ },
  { href: modelsHref, label: "Models", match: /^\/lab\/cardiology\/models(\/|$)/ },
  { href: casesHref, label: "Cases", match: /^\/lab\/cardiology\/cases(\/|$)/ },
  { href: "/lab/ecg", label: "ECG", match: /^\/lab\/ecg(\/|$)/ },
];

/** The section an address belongs to (the explorer when none matches). */
export function sectionOf(pathname: string): string {
  return (SECTIONS.find((s) => s.match.test(pathname)) || SECTIONS[0]).href;
}
