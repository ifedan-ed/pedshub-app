/**
 * The colour tokens the heart drawer paints with, and their values in the
 * light and the dark theme.
 *
 * The drawing names colours by meaning (`arterial`, `venous`, `series5` for
 * mixed blood, `warn` for surgical material, `bg` for text on blood), never by
 * value, exactly as heartkit.py does for figures-go. The values are copied
 * from figures-go (internal/core/theme.go, Light and Dark), so a heart in the
 * lab and the same heart in an article are the same colours. The dark set is
 * figures-go's own designed palette: hues raised in lightness, fills kept low
 * and text on blood switched to the dark background so it keeps 4.5:1 on
 * red, blue and purple. It is not an inversion of the light one.
 *
 * Keep in step with figures-go: if a value changes there, change it here.
 */

export type Theme = Readonly<Record<string, string>>

const SERIES_LIGHT = ['#1f6fb2', '#d55e00', '#008a63', '#c2387d', '#7b5ea8', '#b38600', '#3d8fbf', '#6b6b6b']
const SERIES_SOFT_LIGHT = ['#d6e6f5', '#fbe0cc', '#cdeee2', '#f6d7e6', '#e4dcf0', '#f5e9c2', '#d8ebf6', '#e6e6e6']
const SERIES_DARK = ['#5aa9e6', '#f08a4b', '#3cc597', '#e573a8', '#a98bd6', '#e0b43a', '#7cc0e4', '#a8a8a8']
const SERIES_SOFT_DARK = ['#1e3447', '#47301f', '#173d31', '#45263a', '#322a45', '#40361a', '#213a47', '#363636']

function series(main: string[], soft: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  main.forEach((c, i) => { out[`series${i + 1}`] = c; out[`series${i + 1}_soft`] = soft[i] })
  return out
}

export const LIGHT: Theme = Object.freeze({
  name: 'light',
  bg: '#ffffff', surface: '#f4f6f9', surface_alt: '#e6ebf2',
  ink: '#1d232b', muted: '#5b6573', faint: '#e3e7ed', edge: '#9aa5b4',
  accent: '#d1432f', accent_soft: '#fbe1dc',
  good: '#1d8a4e', warn: '#b87900', bad: '#c0392b',
  good_soft: '#d9f0e2', warn_soft: '#fbeecb', bad_soft: '#f8d9d5',
  flesh: '#f3d3c3', muscle: '#d9796b', arterial: '#d0453a', venous: '#4f6fb8',
  nerve: '#e8c547', bone: '#efe6d2', fat: '#f7e7a6', mucosa: '#eaa6a0', fluid: '#cfe6f5',
  ...series(SERIES_LIGHT, SERIES_SOFT_LIGHT),
})

export const DARK: Theme = Object.freeze({
  name: 'dark',
  bg: '#16191e', surface: '#22272f', surface_alt: '#2d333d',
  ink: '#e8ecf1', muted: '#a3adba', faint: '#2c323b', edge: '#6b7684',
  accent: '#ff7a63', accent_soft: '#4a2620',
  good: '#4cc47f', warn: '#e7ad3c', bad: '#f0705f',
  good_soft: '#173a26', warn_soft: '#3f3215', bad_soft: '#47231f',
  flesh: '#7a5a4d', muscle: '#a1564b', arterial: '#d9574b', venous: '#5f80c8',
  nerve: '#c9a73a', bone: '#8f8674', fat: '#8c7c3f', mucosa: '#9c5f5a', fluid: '#2f4f66',
  ...series(SERIES_DARK, SERIES_SOFT_DARK),
})

/** The font figures-go asks for: the system's interface face first. */
export const FONT_FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
