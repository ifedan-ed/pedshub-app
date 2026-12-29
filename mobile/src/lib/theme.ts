// PedsHub's own look (the web app's default theme), so the two feel like one,
// and its dark twin for a phone set to dark: the app follows the phone's
// setting (app.json `userInterfaceStyle: "automatic"`), with no switch of
// its own. Every screen reads the palette through useColors() or a
// makeStyles() hook, so turning the phone dark recolours what is open.
import { useColorScheme } from "react-native";

const light = {
  bg: "#f0f4f8",
  card: "#ffffff",
  // A typed box: white on a white card in light, sunk into it in dark.
  field: "#ffffff",
  // The chosen part of a segmented control, raised above its track: white in
  // light, a lighter slate in dark, where the card's navy would look sunk.
  raised: "#ffffff",
  border: "#e2e8f0",
  line: "rgba(15,23,42,0.08)",
  primary: "#2563eb",
  // The words and ticks on a filled primary, ok or danger box.
  onFill: "#ffffff",
  primarySoft: "#eff6ff",
  primaryBd: "#bfdbfe",
  // The strongest words: the sign-in page's headings, the practice-exam icon.
  ink: "#0f172a",
  text: "#1e293b",
  muted: "#64748b",
  subtle: "#94a3b8",
  // A dark bar in both themes (the toast, Undo), its words and its button.
  navy: "#0f172a",
  onNavy: "#f8fafc",
  onNavyMuted: "#cbd5e1",
  navyBtn: "#334155",
  shadow: "#0f172a",
  // A sheet's or a dialog's backdrop, and the drawer's lighter one.
  scrim: "rgba(15,23,42,0.45)",
  scrimSoft: "rgba(15,23,42,0.35)",
  correctBg: "#d1fae5",
  correctBd: "#86efac",
  correctFg: "#14532d",
  wrongBg: "#fee2e2",
  wrongBd: "#fca5a5",
  wrongFg: "#7f1d1d",
  explBg: "#f0f9ff",
  explBd: "#38bdf8",
  warnBg: "#fef3c7",
  warnBd: "#fcd34d",
  warnFg: "#92400e",
  // A paler warning (Analysis's locked box) and a topic to focus on.
  warnSoft: "#fffbeb",
  warnSoftBd: "#fde68a",
  focusBg: "#ffedd5",
  focusFg: "#9a3412",
  // The words a search was for, marked in what it opened (mark.search-hit).
  hitBg: "#fde68a",
  hitEdge: "#b4820a",
  // Listen's read-along, the website's values (listen/ReadAlong.css): the
  // sentence being read, the word, a figure, widget or table row being read,
  // and that figure's edge.
  listenSentence: "rgba(254,240,138,0.55)",
  listenWord: "rgba(250,204,21,0.7)",
  listenFigure: "rgba(254,240,138,0.35)",
  listenFigureEdge: "rgba(202,138,4,0.75)",
  danger: "#dc2626",
  dangerSoft: "#fff5f5",
  dangerBd: "#fecaca",
  ok: "#16a34a",
  okSoft: "#ecfdf5",
  // A deck's rating stars.
  star: "#f59e0b",
  // AI Mode's chats drawer, toned as the Tools app's (its sidebar, fill and
  // strong) in PedsHub's slate: the drawer, the search field and a pressed
  // row, and the avatar. `fill` is also a code span's or a key's ground,
  // `strong` a progress track's, `faint` a table head's.
  sidebar: "#f8fafc",
  fill: "#f1f5f9",
  strong: "#e2e8f0",
  faint: "#f8fafc",
  // The widgets' second colour (the learner's estimate, the steps, a
  // warning) beside primary, its deep shade for words on its fill, the
  // brighter amber of a strip, and teal for a target band.
  accent: "#b45309",
  accentDeep: "#7c2d12",
  accentFill: "#d97706",
  teal: "#0f766e",
  // The sign-in page's sky: the top of its wash, the middle, the page, and
  // its card's and boxes' edges.
  skyTop: "#dbeafe",
  skyMid: "#f1f6ff",
  sky: "#f8fbff",
  skyCardBd: "#e6edf7",
  skyFieldBd: "#d5deea",
  // Card statistics' calendar, from fewest reviews to most (after `border`).
  heat1: "#cde2fb",
  heat2: "#86b6ef",
  heat3: "#3987e5",
  heat4: "#1c5cab",
};

/** One palette: every key the light one has, each a colour. A key missing from the dark one is a type error. */
export type Palette = Record<keyof typeof light, string>;

// Slate and navy round PedsHub's blue. Text holds WCAG AA (4.5:1) on `card`
// and `bg`; a filled box takes dark words (`onFill`), because a blue light
// enough to read as text on navy is too light for white words on it.
const dark: Palette = {
  bg: "#0b1220",
  card: "#111a2e",
  field: "#0b1220",
  raised: "#3b4a63",
  border: "#24324a",
  line: "rgba(148,163,184,0.16)",
  primary: "#60a5fa",
  onFill: "#0b1220",
  primarySoft: "#172554",
  primaryBd: "#1e3a8a",
  ink: "#f1f5f9",
  text: "#e2e8f0",
  muted: "#94a3b8",
  subtle: "#7d8ca3",
  navy: "#334155",
  onNavy: "#f8fafc",
  onNavyMuted: "#cbd5e1",
  navyBtn: "#475569",
  shadow: "#000000",
  scrim: "rgba(0,0,0,0.6)",
  scrimSoft: "rgba(0,0,0,0.5)",
  correctBg: "#0d2e22",
  correctBd: "#166534",
  correctFg: "#86efac",
  wrongBg: "#35141a",
  wrongBd: "#7f1d1d",
  wrongFg: "#fca5a5",
  explBg: "#0c2236",
  explBd: "#38bdf8",
  warnBg: "#33260a",
  warnBd: "#854d0e",
  warnFg: "#fcd34d",
  warnSoft: "#271d08",
  warnSoftBd: "#713f12",
  focusBg: "#3b1a0b",
  focusFg: "#fdba74",
  // The website's dark marker (index.css, --marker), a dimmer yellow so the
  // words on it stay the brightest thing.
  hitBg: "rgba(250,204,21,0.32)",
  hitEdge: "#fbbf24",
  // The website's dark read-along (listen/ReadAlong.css).
  listenSentence: "rgba(180,83,9,0.28)",
  listenWord: "rgba(217,119,6,0.55)",
  listenFigure: "rgba(180,83,9,0.18)",
  listenFigureEdge: "rgba(217,119,6,0.8)",
  danger: "#f87171",
  dangerSoft: "#2a1215",
  dangerBd: "#7f1d1d",
  ok: "#4ade80",
  okSoft: "#0d2e22",
  star: "#fbbf24",
  sidebar: "#0e1628",
  fill: "#1a2540",
  strong: "#2a3a55",
  faint: "#0e1628",
  accent: "#fbbf24",
  accentDeep: "#fde68a",
  accentFill: "#f59e0b",
  teal: "#2dd4bf",
  skyTop: "#172554",
  skyMid: "#0f1a33",
  sky: "#0b1220",
  skyCardBd: "#24324a",
  skyFieldBd: "#334155",
  // Reversed: on a dark page the most reviews are the brightest.
  heat1: "#1c3a66",
  heat2: "#1c5cab",
  heat3: "#3987e5",
  heat4: "#86b6ef",
};

export const palettes = { light, dark } as const;
export type Scheme = keyof typeof palettes;

/**
 * The phone's colour scheme. "unspecified" (a system with no setting) is
 * light, the app's look before it had a dark one.
 */
export function useScheme(): Scheme {
  return useColorScheme() === "dark" ? "dark" : "light";
}

/** The palette for the phone's scheme; a component re-renders when the scheme changes. */
export function useColors(): Palette {
  return palettes[useScheme()];
}

/**
 * A hook giving a screen's styles in the phone's scheme. Each scheme's
 * StyleSheet is built once, the first time it is asked for, and kept: a
 * render only picks one, and the styles object stays the same between
 * renders, so memoised children are not redrawn for it.
 *
 *   const useStyles = makeStyles((colors) => StyleSheet.create({ ... }));
 *   function Screen() { const st = useStyles(); ... }
 */
export function makeStyles<T>(build: (colors: Palette, scheme: Scheme) => T): () => T {
  const built: Partial<Record<Scheme, T>> = {};
  return function useStyles() {
    const scheme = useScheme();
    return (built[scheme] ??= build(palettes[scheme], scheme));
  };
}

/** A #rrggbb colour at an opacity, as `rgba(r, g, b, a)` (the widgets' tints). */
export function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`alpha() takes #rrggbb, not ${hex}`);
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})`;
}

// The sizes a widget's words come in (components/widgets), by what they are.
// The website draws the same widgets, and lays its own over these
// (frontend/src/components/widgets/native/theme.js): its article widgets'
// sizes, in rem, so there they follow the reader's browser font size.
export const widgetType = {
  title: { fontSize: 14.5, fontWeight: "600" },
  choice: { fontSize: 13 }, // a preset
  label: { fontSize: 13 }, // a control's name and its value
  input: { fontSize: 15 }, // a typed box
  read: { fontSize: 13.5, lineHeight: 20 }, // a readout line
  legend: { fontSize: 12.5 },
  flag: { fontSize: 13 }, // an error or warning line
  note: { fontSize: 12, lineHeight: 17 }, // the note, and the caption
  echo: { fontSize: 12 }, // "read as: …" under a typed box
  plotLabel: { fontSize: 12.5 }, // a plot's heading, above it
  workHead: { fontSize: 14, fontWeight: "600" }, // "The working, …" (area-function)
  work: { fontSize: 14, lineHeight: 21 }, // a numbered step of the working
  workNote: { fontSize: 12.5 }, // a muted aside inside the working
  warn: { fontSize: 12.5, lineHeight: 17 }, // a caution box above the controls
  number: { fontSize: 15 }, // a typed number beside a slider
  sub: { fontSize: 10 }, // a subscript letter (τ with I or E under it)
} as const;

export const gutter = 16;
export const radius = 12;

/** A page's content on a wide window (a folding iPhone opened, an iPad): no wider than reads well, in the
 * middle. On a phone it changes nothing. For a page's contentContainerStyle, and the bars beneath it. */
export const page = { width: "100%", maxWidth: 720, alignSelf: "center" } as const;

/** A card's soft shadow, in the palette's shadow colour (black in dark, where slate would not show). */
export const shadow = (colors: Palette) => ({
  shadowColor: colors.shadow,
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
});
