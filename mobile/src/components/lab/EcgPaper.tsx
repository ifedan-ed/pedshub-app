// One ECG on the screen: the website's drawer (@lab/ecg) mapped to
// react-native-svg (lib/lab/ecgDrawing.ts), in a box that scrolls sideways
// on a phone and settles on the 12-lead page's columns, with an optional
// overlay (calipers, the worked answer's marks) in the same millimetres.
//
// Speed: the paper and its traces are one memoised layer, drawn again only
// when the ECG, the theme or the scale (the box's width) changes. Scrolling
// is the scroll view's own; a caliper moving re-renders only the overlay and
// its handles, never the trace.
import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import { PanResponder, Platform, ScrollView, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { tauAt, xAt, type EcgDrawing, type EcgTheme } from "@lab/ecg";
import { snapsMm } from "@lab/ecglab/view";

import { ECG_WEB_FONT, ecgNodes, ptPerMm, type EcgNode } from "@/lib/lab/ecgDrawing";
import { makeStyles } from "@/lib/theme";

const FONT = Platform.OS === "web" ? ECG_WEB_FONT : undefined;
// A touch that moves further than this is a scroll, not a tap (the website's TAP_SLOP_PX).
const TAP_SLOP = 10;
// A caliper handle's touch target, in points.
const HANDLE_TARGET = 44;

/** Elements of the mapping, one react-native-svg element each. */
export function EcgNodes({ nodes }: { nodes: readonly EcgNode[] }) {
  return (
    <>
      {nodes.map((n) => {
        switch (n.tag) {
          case "rect": return <Rect key={n.key} {...n.props} />;
          case "path": return <Path key={n.key} {...(n.props as { d: string })} />;
          case "line": return <Line key={n.key} {...n.props} />;
          case "circle": return <Circle key={n.key} {...n.props} />;
          case "text": return <SvgText key={n.key} {...n.props}>{n.text}</SvgText>;
        }
      })}
    </>
  );
}

const Trace = memo(function Trace({ drawing, theme, pt }: { drawing: EcgDrawing; theme: EcgTheme; pt: number }) {
  const nodes = useMemo(() => ecgNodes(drawing, theme, pt, FONT), [drawing, theme, pt]);
  return (
    <Svg width={drawing.width * pt} height={drawing.height * pt} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
      <EcgNodes nodes={nodes} />
    </Svg>
  );
});

/** A caliper end's handle: a 44-point target over the drawn knob, dragged along the time axis. */
function Handle({ x, pt, drawing, onMove, onHold, testID }: {
  x: number; pt: number; drawing: EcgDrawing; onMove: (tau: number) => void; onHold: (held: boolean) => void; testID: string;
}) {
  const st = useStyles();
  // Where the drag began (paper mm and the finger's page x). Page
  // coordinates, not the responder's own dx: the responder is made fresh each
  // render (as the widgets' sliders' are), and a fresh one has no gesture. Set
  // on the press, a discrete event whose render is flushed before the next
  // move, so every move reads it.
  const [start, setStart] = useState({ x: 0, page: 0 });
  const row = drawing.rows[0];
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // Once held, the scroll view may not take the drag away.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { setStart({ x, page: e.nativeEvent.pageX }); onHold(true); },
    onPanResponderMove: (e) => onMove(tauAt(row, start.x + (e.nativeEvent.pageX - start.page) / pt)),
    onPanResponderRelease: () => onHold(false),
    onPanResponderTerminate: () => onHold(false),
  });
  return (
    <View {...responder.panHandlers} testID={testID} accessibilityRole="adjustable" accessibilityLabel="Caliper"
      style={[st.handle, { left: x * pt - HANDLE_TARGET / 2 }]} />
  );
}

export function EcgPaper({ drawing, theme, label, overlay, onTap, ends, onEnd }: {
  drawing: EcgDrawing;
  theme: EcgTheme;
  /** What a screen reader calls the paper: the ECG's title, or "ECG" where it must not be named yet. */
  label: string;
  /** Drawn over the paper, given the scale (points a millimetre). */
  overlay?: (pt: number) => ReactNode;
  /** A tap on the paper, at a moment of the recording (ms). */
  onTap?: (tau: number) => void;
  /** The calipers' ends in ms, for their handles. */
  ends?: { a: number | null; b: number | null };
  onEnd?: (end: "a" | "b", tau: number) => void;
}) {
  const st = useStyles();
  const [width, setWidth] = useState(0);
  const [held, setHeld] = useState(false);
  const pt = ptPerMm(drawing, width);
  const snaps = useMemo(() => snapsMm(drawing).map((mm) => mm * pt), [drawing, pt]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const row = drawing.rows[0];

  // A tap is a press that ends where it began; anything further is the
  // scroll view's, which may take the touch over at any time.
  // Held in a ref, read only in the handlers: a press re-renders nothing.
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const tapHandlers = onTap ? {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => true,
    onResponderGrant: (e: GestureResponderEvent) => { press.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, at: e.nativeEvent.locationX }; },
    onResponderRelease: (e: GestureResponderEvent) => {
      const p = press.current;
      press.current = null;
      if (p && Math.hypot(e.nativeEvent.pageX - p.x, e.nativeEvent.pageY - p.y) <= TAP_SLOP) onTap(tauAt(row, p.at / pt));
    },
    onResponderTerminate: () => { press.current = null; },
  } : {};

  return (
    <View onLayout={onLayout} style={[st.box, { backgroundColor: theme.paper }]} accessible={!onTap}
      accessibilityRole="image" accessibilityLabel={label} testID="ecg-paper">
      {width > 0 ? (
        <ScrollView horizontal scrollEnabled={!held} showsHorizontalScrollIndicator
          snapToOffsets={snaps.length > 1 ? snaps : undefined} decelerationRate="fast">
          <View style={{ width: drawing.width * pt, height: drawing.height * pt }}>
            <Trace drawing={drawing} theme={theme} pt={pt} />
            {overlay ? (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <Svg width={drawing.width * pt} height={drawing.height * pt} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
                  {overlay(pt)}
                </Svg>
              </View>
            ) : null}
            {onTap ? <View style={StyleSheet.absoluteFill} {...tapHandlers} testID="ecg-tap" /> : null}
            {ends && onEnd ? (["a", "b"] as const).map((end) => (ends[end] === null ? null : (
              <Handle key={end} testID={`caliper-${end}`} x={xAt(row, ends[end] as number)} pt={pt} drawing={drawing}
                onMove={(tau) => onEnd(end, tau)} onHold={setHeld} />
            ))) : null}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  box: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: "hidden", minHeight: 120 },
  handle: { position: "absolute", top: 0, width: HANDLE_TARGET, height: HANDLE_TARGET },
}));
