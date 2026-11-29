// The one thing every widget link in an article's markdown has in common —
// `/widgets/<name>` — kept apart from the registry (./index.tsx) and from
// every native widget component, so it can be read without pulling in
// react-native or react-native-svg (neither loads under plain Node).
// tests/widgets-sync.test.cjs runs this directly for exactly that reason.
const WIDGET_PATH = /^\/widgets\/([a-z0-9-]+)\/?$/;

/** The name a figure line's src gives, when it is a widget link at all
 * (built natively or not yet) — so a caller never falls back to treating it
 * as a picture and asking the server for it. */
export function widgetNameFor(src?: string | null): string | null {
  const match = WIDGET_PATH.exec(src || "");
  return match ? match[1] : null;
}
