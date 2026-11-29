// The lab screens' data and state: each loader runs once, when a lab screen
// first asks for it (import(), so none of the lab is read with the app, and
// on the web build each is a chunk of its own), and the model state is the
// website's useModelRun (components/cardiology/ModelParts.jsx) over the
// same shared functions. The maths stays in @lab; this holds inputs.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ecgIndex, type CasesFile } from "@lab/cardiology/cases";
import { applyBinding, evaluate, type Bound, type Inputs, type Model, type ModelBinding, type Values } from "@lab/cardiology/models";
import { ECG_DARK, ECG_LIGHT, type Ecg, type EcgTheme } from "@lab/ecg";
import { loadLesions, loadNormal, loadPractice, loadRhythms } from "@lab/ecglab/data";
import { DARK, LIGHT, buildHeart, type Drawing, type Lesion, type Theme } from "@lab/heart";

import { useScheme } from "@/lib/theme";

import { resolvedLesion } from "./built";

import type { Kit } from "./kit";

/** A loader's state: the value, or that it failed (shown once, never retried behind the learner's back). */
export interface Loaded<T> { value: T | null; failed: boolean }

function useLoad<T>(load: (() => Promise<T>) | null): Loaded<T> {
  const [state, setState] = useState<{ load: typeof load; value: T | null; failed: boolean }>({ load: null, value: null, failed: false });
  useEffect(() => {
    if (!load) return undefined;
    let live = true;
    load()
      .then((value) => { if (live) setState({ load, value, failed: false }); })
      .catch(() => { if (live) setState({ load, value: null, failed: true }); });
    return () => { live = false; };
  }, [load]);
  // Until this loader's answer arrives, nothing of an earlier one shows.
  return state.load === load ? { value: state.value, failed: state.failed } : { value: null, failed: false };
}

const loadKit = () => import("./kit") as Promise<Kit>;
const loadCases = () => import("@lab/cardiology/kit/cases.json").then((m) => (m.default ?? m) as unknown as CasesFile);
const loadAllEcgs = () => Promise.all([loadNormal(), loadLesions(), loadRhythms(), loadPractice()])
  .then(([normal, lesions, rhythms, practice]) => ecgIndex({ normal, lesions, rhythms, practice }));

/** The cardiology lab's data (lib/lab/kit.ts); `needed` false loads nothing (an ECG section without links to it). */
export const useKit = (needed = true) => useLoad(needed ? loadKit : null);
/** The bedside cases. */
export const useCases = () => useLoad(loadCases);
/** Every ECG by id, fetched only when `needed` (a case with an ECG step). */
export const useEcgs = (needed: boolean): Loaded<Map<string, Ecg>> => useLoad(needed ? loadAllEcgs : null);

const SECTION_LOADERS = { normal: loadNormal, lesions: loadLesions, rhythms: loadRhythms, practice: loadPractice } as const;
export type EcgSectionData = Awaited<ReturnType<(typeof SECTION_LOADERS)[keyof typeof SECTION_LOADERS]>>;
/** One ECG section's data file, loaded when the section opens (null: none). */
export const useEcgSection = (section: keyof typeof SECTION_LOADERS | null): Loaded<EcgSectionData> =>
  useLoad<EcgSectionData>(section ? SECTION_LOADERS[section] : null);

/**
 * The drawings' palette: the figures' dark one when the phone (or the
 * browser of the web build) is in dark mode, as Dr Ike's figures follow it
 * (AiFigures), so a drawing and the app's screen round it are always in the
 * same scheme (theme.ts decides it, for both).
 */
export function useLabThemes(): { heart: Theme; ecg: EcgTheme; dark: boolean } {
  const dark = useScheme() === "dark";
  return { heart: dark ? DARK : LIGHT, ecg: dark ? ECG_DARK : ECG_LIGHT, dark };
}

/** A resolver for applyBinding: each lesion resolved once per kit (lib/lab/built.ts). */
export function useResolver(kit: Kit | null): (name: string) => Lesion {
  return useCallback((name: string) => {
    if (!kit) throw new Error("the lab has not loaded");
    return resolvedLesion(kit, name);
  }, [kit]);
}

export type ModelResult =
  | { values: Values; bound: Bound; drawing: Drawing; error: null }
  | { values: null; bound: null; drawing: null; error: Error };

/**
 * The learner's inputs and what they draw. `key` names what the inputs
 * belong to (a model over a heart, or a case's step): a new key starts from
 * `start` in the same render, so no frame draws one heart with the last
 * one's numbers. Each change evaluates the model (microseconds), applies the
 * binding and builds the heart (a couple of milliseconds); nothing runs while
 * nothing moves.
 */
export function useModelRun({ kit, model, binding, start, key }: {
  kit: Kit | null; model: Model | null; binding: ModelBinding | null; start: Inputs | null; key: string | null;
}) {
  const [held, setHeld] = useState<{ key: string | null; inputs: Inputs | null }>({ key: null, inputs: null });
  const inputs = held.key === key ? held.inputs : start;
  const setInputs = useCallback((next: Inputs | ((cur: Inputs) => Inputs)) => setHeld((cur) => {
    const base = (cur.key === key ? cur.inputs : start) as Inputs;
    return { key, inputs: typeof next === "function" ? next(base) : next };
  }), [key, start]);
  const resolve = useResolver(kit);
  const result = useMemo<ModelResult | null>(() => {
    if (!kit || !model || !binding || !inputs) return null;
    try {
      const values = evaluate(model, inputs);
      const bound = applyBinding(model, binding, values, resolve);
      return { values, bound, drawing: buildHeart(bound.lesion, kit.geometry), error: null };
    } catch (error) {
      return { values: null, bound: null, drawing: null, error: error as Error };
    }
  }, [kit, model, binding, inputs, resolve]);
  return { inputs, setInputs, result };
}
