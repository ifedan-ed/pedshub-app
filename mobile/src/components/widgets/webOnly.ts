// Props only a browser reads. The website draws these widgets too, on
// react-native-web (frontend/vite.config.js), and there a View is a DOM
// element: it can take keyboard focus (tabIndex), answer keys (onKeyDown) and
// carry ARIA a screen reader in a browser understands (aria-pressed,
// aria-valuetext, …) — things react-native-web passes straight through to the
// element. On iOS and Android this is an empty object, so a phone build is
// exactly what it was before the website used these files.
import { Platform } from "react-native";
import type { ViewStyle } from "react-native";

import { numberForKey, numberText, type NumberLimits } from "./numberKeys";

export function webOnly<T extends object>(props: T): T | Record<string, never> {
  return Platform.OS === "web" ? props : {};
}

/**
 * A plot the reader drags across (a PanResponder on the View round it), as a
 * browser should show it — the site's old `.aw-drag`: a sideways-arrows
 * cursor, a mouse drag that never selects the words around it, and on a
 * touch screen a sideways drag that moves the reading while an up-and-down
 * swipe still scrolls the page. Spread through webOnly. Not in React
 * Native's style types (none of it means anything on a phone), hence the cast.
 */
export const plotDragOnTheWeb = { cursor: "ew-resize", userSelect: "none", touchAction: "pan-y" } as unknown as ViewStyle;

/**
 * How a drag (a PanResponder on a plot or a slider) shares a swipe with the
 * page; spread into PanResponder.create. On a phone the drag keeps the
 * gesture once it has it, and takes it up again on a move, as it always has.
 * In a browser the page scrolling under the finger — a swipe that began on
 * the plot or a slider and went up or down — ends the drag, as it ends a
 * native slider's, and the rest of that swipe does not start it again:
 * otherwise the reading would follow the finger all the way down the page.
 */
export const dragAndScroll = Platform.OS === "web"
  ? { onMoveShouldSetPanResponder: () => false, onPanResponderTerminationRequest: () => true }
  : { onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false };

/**
 * A row of presets, one of which is chosen — on the phone a radio group (a
 * View with accessibilityRole "radiogroup", each preset a Pressable with
 * accessibilityRole "radio"). In a browser a radio group promises a single
 * Tab stop and arrow keys that move the choice, which these do not have; so
 * there, as on the site's own widgets, the row is a group of toggle buttons:
 * each preset a button that says whether it is the chosen one
 * (aria-pressed), its own Tab stop, chosen with Enter or Space
 * (react-native-web's Pressable answers both for role="button").
 */
export const webPresetGroup = webOnly({ role: "group" as const });

export function webPreset(chosen: boolean) {
  return webOnly({ role: "button" as const, "aria-pressed": chosen });
}

/**
 * A typed number box (a TextInput) as the site's own <input type="number">
 * was to a browser, which react-native-web's TextInput cannot render: a
 * screen reader hears a spin button with its value and, where the site's box
 * had them, its limits; the up and down arrows step it (numberForKey).
 * `onText` takes the new text as if typed. Spread into the TextInput; an
 * empty object on iOS and Android.
 */
export function webNumberBox(text: string, limits: NumberLimits, onText: (next: string) => void) {
  const n = Number(text);
  return webOnly({
    role: "spinbutton" as const,
    "aria-valuemin": limits.min,
    "aria-valuemax": limits.max,
    "aria-valuenow": text.trim() !== "" && Number.isFinite(n) ? n : undefined,
    onKeyPress: (e: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
      const next = numberForKey(e.key ?? e.nativeEvent?.key ?? "", text, limits);
      if (next === null) return;
      e.preventDefault?.(); // the arrow steps the number, not the caret
      onText(next);
    },
  });
}

/** What a typed number box keeps of the typed text: in a browser only what <input type="number"> takes (numberText); on the phone all of it, as before. */
export const webNumberText = (typed: string) => (Platform.OS === "web" ? numberText(typed) : typed);
