import type { BloodKind } from './types'

/*
 * The colour tokens the drawing uses, by meaning (figures/README.md, "Colour
 * and legend"). Values per theme are in theme.ts.
 */

/** Blood colours. Mixed blood is series5 (purple), flat, so it can be named in the legend. */
export const BLOOD: Readonly<Record<BloodKind, string>> = { arterial: 'arterial', venous: 'venous', mixed: 'series5' }
export const LEGEND_BLOOD: [BloodKind, string][] = [['arterial', 'Oxygen-rich'], ['venous', 'Oxygen-poor'], ['mixed', 'Mixed']]
export const SURG = 'warn'
export const SURG_FILL = 'warn_soft'
/** Text and arrows on blood are the background colour: 4.5:1 on all three bloods in both themes. */
export const ON_BLOOD = 'bg'
export const WALL = 'surface_alt'
export const WALL_EDGE = 'edge'
export const MARK = 'ink'
