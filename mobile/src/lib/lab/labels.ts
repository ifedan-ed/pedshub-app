// The explorer's words and swatches, taken from the drawer where it has
// them (its legend), so the card under the heart names blood as the
// heart's own legend does.
import { BLOOD, LEGEND_BLOOD } from "@lab/heart/tokens";
import type { BloodKind, Layers, Theme } from "@lab/heart";

/** "Oxygen-rich", "Oxygen-poor", "Mixed". */
export const BLOOD_NAMES = Object.fromEntries(LEGEND_BLOOD) as Readonly<Record<BloodKind, string>>;

/** The colour a kind of blood is drawn in under a theme. */
export function bloodColour(theme: Theme, kind: BloodKind): string {
  return theme[BLOOD[kind]];
}

/** The four switches, in the website's order. */
export const LAYER_SWITCHES: readonly [keyof Layers, string][] = [
  ["arrows", "Arrows"], ["sats", "Saturations"], ["pressures", "Pressures"], ["names", "Names"],
];
