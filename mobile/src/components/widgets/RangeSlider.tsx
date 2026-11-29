// A labelled slider — the website's `.aw-control` (a <label>, an <output>
// showing the value, and an <input type="range">). No slider library: just
// the core gesture responder system and a measured track width, matching
// the app's own gesture controls elsewhere (e.g. Figure.tsx's pinch/pan).
//
// The responder is created fresh every render, as AreaFunctionWidget's own
// plot-drag responder is — a ref held across renders would have to be read
// during render to pass its panHandlers down, which the lint rules here
// (and the React Compiler) treat as a bug, since a ref is for effects and
// event handlers, not render output.
//
// The website draws this same slider (on react-native-web), where a reader
// may have a keyboard: there the track is a tab stop that answers the arrow
// keys, Page Up/Down, Home and End (./sliderKeys), rings the thumb while
// focus came from the keyboard, gives a screen reader its value as the
// label above it reads, and stays visible in a browser's forced-colours
// mode. All of that goes through webOnly: a phone has none of it.
//
// On every platform the thumb stays inside its own control at either end of
// the range, and a press on the thumb keeps its value until the finger (or
// mouse) moves (./sliderGeometry).
import { useState } from "react";
import { PanResponder, Platform, StyleSheet, Text, View } from "react-native";
import type { LayoutChangeEvent, ViewStyle } from "react-native";

import { makeStyles, widgetType } from "@/lib/theme";
import { grabOffset, THUMB_INSET, THUMB_RADIUS, thumbFraction, travelFor, valueAtX } from "./sliderGeometry";
import { snapToStep, valueForKey } from "./sliderKeys";
import { dragAndScroll, webOnly } from "./webOnly";

// The parts of a browser's keyboard and focus events the web-only handlers
// read (react-native-web hands them the DOM's own React events).
type WebKeyEvent = { key?: string; preventDefault?: () => void };
type WebFocusEvent = { currentTarget?: { matches?: (selector: string) => boolean } | null };

export function RangeSlider({
  label, name, value, min, max, step, valueLabel, onChange,
}: {
  label: string;
  /** What a screen reader in a browser calls the slider, where the website's
   * own widget named it other than by its label ("Dose, mg" for "Dose"), or
   * where the slider has no label of its own (one with a typed box beside it,
   * under a heading: "Weight slider"). The phone reads the label, as before. */
  name?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueLabel: string;
  onChange: (v: number) => void;
}) {
  const st = useStyles();
  const [trackWidth, setTrackWidth] = useState(0);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width);

  // Where along the track the thumb is (0 to 1), and the stretch its centre
  // travels: the track less a thumb's radius at each end (THUMB_INSET), so a
  // thumb at either end stays inside this control.
  const frac = thumbFraction(value, min, max);
  const span = travelFor(trackWidth);
  // How far from the thumb's centre this drag took hold of it (0 for a press
  // on the bare track). Set on the press, a discrete event whose render is
  // flushed before the next move, so every move reads this press's offset.
  const [grab, setGrab] = useState(0);

  const setFromX = (x: number, held: number) => {
    // In a browser the grid of an <input type="range"> (steps from min); on
    // the phone its own, as before (steps from 0). See valueAtX.
    const next = valueAtX(x, held, min, max, step, trackWidth, Platform.OS === "web");
    if (next !== null) onChange(next);
  };

  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    ...dragAndScroll,
    onPanResponderGrant: (e) => {
      // A press on the thumb itself keeps the value, as a native slider's
      // does, and the drag then moves it by as much as the finger moves; a
      // press on the bare track still jumps there.
      const x = e.nativeEvent.locationX;
      const held = grabOffset(x, value, min, max, trackWidth);
      setGrab(held);
      setFromX(x, held);
    },
    onPanResponderMove: (e) => setFromX(e.nativeEvent.locationX, grab),
  });

  // DOM attributes and handlers, typed loosely on purpose: React Native's own
  // prop types describe a phone's View, and these are read only by a browser.
  const keyboard: object = {
    role: "slider",
    tabIndex: 0,
    "aria-label": name ?? label,
    "aria-orientation": "horizontal",
    "aria-valuemin": min,
    "aria-valuemax": max,
    // The value as a browser's <input type="range"> would hold it: on its
    // grid and inside its ends (a preset's rate of 8 on a 10-80 slider is
    // 10 there, as the thumb, drawn at the end, shows).
    "aria-valuenow": snapToStep(value, min, max, step),
    // A slider with no value shown beside it says its number, as a native one does.
    "aria-valuetext": valueLabel || String(value),
    onKeyDown: (e: WebKeyEvent) => {
      const next = valueForKey(e.key ?? "", value, min, max, step);
      if (next === null) return;
      e.preventDefault?.(); // an arrow or Page Down moves the slider, not the page
      setKeyboardFocus(true);
      if (next !== value) onChange(next);
    },
    // Focus from Tab rings the thumb; focus from a click or a drag does not —
    // the browser's own :focus-visible judgement, as for a native slider.
    onFocus: (e: WebFocusEvent) => setKeyboardFocus(Boolean(e.currentTarget?.matches?.(":focus-visible"))),
    onBlur: () => setKeyboardFocus(false),
  };

  // The fill and the thumb, in points inside the inset.
  const fillAt = { left: THUMB_INSET, width: frac * span };
  const thumbAt = { left: THUMB_INSET + frac * span };

  return (
    <View style={st.control}>
      <View style={st.head}>
        <Text style={st.label}>{label}</Text>
        <Text style={st.output}>{valueLabel}</Text>
      </View>
      <View
        style={[st.track, webOnly(trackOnTheWeb)]}
        onLayout={onLayout}
        {...responder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value }}
        {...webOnly(keyboard)}
      >
        <View style={[st.trackLine, webOnly(edgeOnTheWeb)]} />
        {trackWidth > 0 && <View style={[st.fill, fillAt, webOnly(edgeOnTheWeb)]} />}
        {trackWidth > 0 && <View style={[st.thumb, thumbAt, webOnly(thumbEdgeOnTheWeb), keyboardFocus && st.thumbFocus]} />}
      </View>
    </View>
  );
}

// Web only: the thumb's own ring (thumbFocus) stands in for the browser's box
// round the whole track; a mouse drag never selects the words beside it; and
// on a touch screen a sideways drag moves the thumb while an up-and-down one
// still scrolls the page. Not in React Native's style types (touchAction and
// an outline of "none" have no meaning on a phone), hence the cast.
const trackOnTheWeb = { cursor: "pointer", userSelect: "none", outlineStyle: "none", touchAction: "pan-y" } as unknown as ViewStyle;

// Web only: a browser in forced-colours mode (Windows High Contrast) repaints
// every background as the page's own, which would leave the track, its fill
// and the thumb invisible. It repaints a border in the text colour, even a
// transparent one — so each part carries a transparent border: unseen
// otherwise (its background shows through it, and the box keeps its size),
// and in forced colours the track and a ring for the thumb.
const edgeOnTheWeb: ViewStyle = { borderWidth: 1, borderStyle: "solid", borderColor: "transparent" };
const thumbEdgeOnTheWeb: ViewStyle = { ...edgeOnTheWeb, borderWidth: 2 };

const useStyles = makeStyles((colors) => StyleSheet.create({
  control: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  label: { ...widgetType.label, color: colors.muted },
  output: { ...widgetType.label, color: colors.text, fontVariant: ["tabular-nums"] },
  track: { height: 28, justifyContent: "center" },
  // The track's ends sit a thumb's radius inside the control (THUMB_INSET),
  // as a browser's own slider's do: a thumb at either end stays within its
  // control instead of reaching over the 8-pt gap onto the one beside it.
  trackLine: { height: 4, borderRadius: 2, marginHorizontal: THUMB_INSET, backgroundColor: colors.border },
  fill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: colors.primary },
  thumb: { position: "absolute", width: 2 * THUMB_RADIUS, height: 2 * THUMB_RADIUS, borderRadius: THUMB_RADIUS, backgroundColor: colors.primary, marginLeft: -THUMB_RADIUS, top: 4 },
  thumbFocus: { outlineColor: colors.primary, outlineStyle: "solid", outlineWidth: 2, outlineOffset: 3 },
}));
