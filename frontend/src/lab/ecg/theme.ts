/*
 * ECG paper in the two themes.
 *
 * Light is the paper a ward prints: white with a red-pink millimetre grid and
 * a near-black trace. Dark is designed for a dark screen rather than
 * inverted (an inverted grid turns cyan and glares): a charcoal paper, the
 * grid kept in the same rose family but low in contrast so it recedes, and a
 * pale trace that stands out from it. The small squares stay visible at
 * phone size in both, because the learner counts them.
 */

export interface EcgTheme {
  name: 'light' | 'dark'
  paper: string
  small: string
  large: string
  trace: string
  label: string
  /** Calipers and the worked answer's marks: a colour the grid does not use. */
  mark: string
  /** Stroke widths in screen pixels, whatever the zoom. */
  traceWidth: number
  smallWidth: number
  largeWidth: number
}

export const ECG_LIGHT: EcgTheme = Object.freeze({
  name: 'light',
  paper: '#fffdfc',
  small: '#f5cfcb',
  large: '#e3928b',
  trace: '#1b1d21',
  label: '#7a2e28',
  mark: '#1f6fb2',
  traceWidth: 1.35,
  smallWidth: 0.6,
  largeWidth: 1,
})

export const ECG_DARK: EcgTheme = Object.freeze({
  name: 'dark',
  paper: '#16191e',
  small: '#2f2529',
  large: '#5a3a3f',
  trace: '#eef1f4',
  label: '#d9a8a3',
  mark: '#5aa9e6',
  traceWidth: 1.35,
  smallWidth: 0.6,
  largeWidth: 1,
})
