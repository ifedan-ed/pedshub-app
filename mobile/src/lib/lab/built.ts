// Hearts resolved and built once per kit: resolving a stage over the stages
// it extends and building its drawing take a few milliseconds, and a screen
// asks for the same heart on every render, step and model change. Kept
// outside React (a cache per loaded kit) so a render only reads it.
import { focusParts, keepIds, type Operation, type OperationStep } from "@lab/cardiology/operations";
import { buildHeart, resolveLesion, type Drawing, type Lesion, type Part } from "@lab/heart";

import type { Kit } from "./kit";

const resolved = new WeakMap<Kit, Map<string, Lesion>>();
const built = new WeakMap<Kit, Map<string, Drawing>>();

function cacheFor<T>(caches: WeakMap<Kit, Map<string, T>>, kit: Kit): Map<string, T> {
  let c = caches.get(kit);
  if (!c) { c = new Map(); caches.set(kit, c); }
  return c;
}

/** A lesion merged over the stages it extends (resolveLesion never changes what it is given). */
export function resolvedLesion(kit: Kit, name: string): Lesion {
  const c = cacheFor(resolved, kit);
  let l = c.get(name);
  if (!l) { l = resolveLesion(name, kit.lesionSource); c.set(name, l); }
  return l;
}

/** A lesion's drawing as the kit prints it. An error in the data is thrown, never drawn round. */
export function builtHeart(kit: Kit, name: string): Drawing {
  const c = cacheFor(built, kit);
  let d = c.get(name);
  if (!d) { d = buildHeart(resolvedLesion(kit, name), kit.geometry); c.set(name, d); }
  return d;
}

const opLesions = new WeakMap<Operation, readonly (Lesion | null)[]>();
const stepViews = new WeakMap<OperationStep, StepHeart>();

/** An operation's steps' hearts as the files print them (null where a step draws none), for the numbers compared across steps. */
export function stepLesions(kit: Kit, op: Operation): readonly (Lesion | null)[] {
  let l = opLesions.get(op);
  if (!l) { l = op.steps.map((s) => (s.lesion ? resolvedLesion(kit, s.lesion) : null)); opLesions.set(op, l); }
  return l;
}

export interface StepHeart { drawing: Drawing | null; focus: Part[]; keep: string[] }
/**
 * A step's heart, the parts it is about and the ids kept in full colour,
 * once per step: the same objects every render, so the drawing's memo holds.
 * A focus the drawing lacks is thrown (operations.ts focusParts).
 */
export function stepHeart(kit: Kit, step: OperationStep): StepHeart {
  let v = stepViews.get(step);
  if (!v) {
    const drawing = step.lesion ? builtHeart(kit, step.lesion) : null;
    const focus = drawing ? focusParts(step, drawing) : [];
    v = { drawing, focus, keep: keepIds(focus) };
    stepViews.set(step, v);
  }
  return v;
}
