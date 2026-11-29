// The pixel width a widget's plot is given, so its text stays readable on a
// phone — the native twin of the website's usePlotWidth (frontend/src/
// components/widgets/usePlotWidth.js). On the web that measures the box with
// a ResizeObserver; on the phone the box's own layout pass already does
// that, so this just reads it from onLayout.
import { useCallback, useState } from "react";
import { Platform } from "react-native";
import type { LayoutChangeEvent } from "react-native";

import { plotWidthOn } from "./plotWidth";

export function useWidgetWidth(fallback = 320): [number, (e: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(fallback);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0) setWidth(w);
  }, []);
  return [width, onLayout];
}

/** The width a plot is drawn at, for its box's measured width (plotWidth.ts). */
export function plotWidthFor(width: number): number {
  return plotWidthOn(width, Platform.OS === "web");
}
