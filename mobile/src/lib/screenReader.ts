// Whether a screen reader (VoiceOver, TalkBack) is on, for the whole app at
// once: one question to the phone and one listener, however many screens
// and texts ask.
//
// Why reading text asks (components/ReadingText): the iPhone's selectable
// text view (@bsky.app/react-native-uitextview) has no accessibility of its
// own, so with VoiceOver on a link in a paragraph would be read as plain
// words and a citation mark as a bare number. With a screen reader on,
// reading text is drawn as React Native's Text instead, whose links
// VoiceOver finds and announces ("1 link found"), and an AI answer's
// citation is its tappable chip again, read as "Source n". Selection is the
// screen reader's own then (its rotor and text selection work on Text).
//
// The phone answers asynchronously, so ReadingText asks (`prime`) as soon
// as it is loaded, at the app's start: the answer is in long before an
// article is open.
import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let on = false;
let started = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  const value = !!next;
  if (value === on) return;
  on = value;
  for (const fn of listeners) fn();
}

/** Asks the phone once, and listens for the screen reader turning on or off from then on. */
export function prime() {
  if (started) return;
  started = true;
  AccessibilityInfo.isScreenReaderEnabled().then(set, () => {});
  AccessibilityInfo.addEventListener("screenReaderChanged", set);
}

function subscribe(fn: () => void) {
  prime();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Whether a screen reader is on now (false until the phone has answered). */
export const screenReaderOn = () => on;

/** Whether a screen reader is on; the component draws again when it turns on or off. */
export function useScreenReader(): boolean {
  return useSyncExternalStore(subscribe, screenReaderOn, screenReaderOn);
}
