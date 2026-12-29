// A picture in the text, and the viewer it opens, as the website's
// (frontend/src/components/ImageFigure.jsx): the whole screen, dark; what is
// known about the figure above it (title, where it sits, caption, source and
// licence), which can be put away; and for an article's figure every figure
// of that article in reading order, "3 of 12" with arrows and a swipe, and a
// strip of them along the foot. Only ✕ or Back closes it.
//
// The looking uses the phone's own gestures: pinch or double-tap to zoom on
// the point touched, drag to move about a zoomed picture. What is known about
// a figure comes from /media/by-path when it is opened; a question's picture
// during a session is shown on its own, as the website does.
import { useEffect, useRef, useState } from "react";
import { FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withDecay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useQuery } from "@tanstack/react-query";

import { api, bareUploadPath, pictureHeaders, uploadUrl } from "@/lib/api";
import { clipShape } from "@/lib/pictureShape";
import { useColors } from "@/lib/theme";
import { Icon } from "./Icon";
import { ClipBox, InlinePicture, isMoving, isVector, SvgPicture, Thumb, Unavailable, useSvg } from "./Picture";
import { SaveButton } from "./SaveToCollection";

type Figure = {
  id?: number; path: string;
  // A picture the server sent itself, as a data: URL (an AI Mode figure's
  // PNG, DrawnFigureViewer), shown instead of anything at `path`.
  src?: string | null; title?: string | null; caption?: string | null; source?: string | null; source_url?: string | null;
  license?: string | null; modality_label?: string | null; section_title?: string | null; width?: number | null; height?: number | null;
};
type Known = Figure & { alt_text?: string | null; gallery?: { article_title?: string | null; figures: Figure[] } | null };

// The viewer is dark in both themes, as a photo viewer is: its own colours.
const BG = "#0b1220";
const INK = "#e2e8f0";
const SOFT = "#cbd5e1";
const MUTED = "#94a3b8";
const LINE = "rgba(255,255,255,0.1)";
const THUMB = 52;
const THUMB_GAP = 8;
const MAX_ZOOM = 5;
const TAP_ZOOM = 2.5;
// Drawn at twice the size it is shown, so a zoomed picture stays sharp.
const SHARP = 2;

/** A picture from /uploads that opens in the figure viewer when tapped
 * (`onOpen`: told when it is). */
export function AuthImage({ path, attemptId, maxWidth, aspect, alt, onOpen }: {
  path?: string | null; attemptId?: number | null; maxWidth?: number; aspect?: number; alt?: string | null; onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!path) return null;
  return (
    <>
      <Pressable onPress={() => { onOpen?.(); setOpen(true); }} style={{ width: "100%", maxWidth }} accessibilityRole="imagebutton"
        accessibilityLabel={alt ? `Open figure: ${alt}` : "Open figure"}>
        <InlinePicture path={path} attemptId={attemptId} maxWidth={maxWidth} aspect={aspect} />
      </Pressable>
      {open ? <FigureViewer path={path} alt={alt} aspect={aspect} attemptId={attemptId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** `aspect`: the opened figure's shape as its opener knew it (AuthImage's),
 * for its box until /media/by-path has answered, and for good when that is
 * not asked (a question's picture, `attemptId`), as the website's viewer
 * takes the inline figure's width and height. */
export function FigureViewer({ path, alt, aspect, attemptId, onClose }: {
  path: string; alt?: string | null; aspect?: number; attemptId?: number | null; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const known = useQuery({
    queryKey: ["media-by-path", bareUploadPath(path)],
    queryFn: () => api.get<Known>(`/media/by-path?path=${encodeURIComponent(path)}`),
    enabled: !attemptId, retry: false, staleTime: 10 * 60_000,
  });
  const asset = known.data;
  // The article's figures in reading order, opened on the one tapped (matched
  // on the stored path: the text has /uploads/media/x.svg, the gallery media/x.svg).
  const figures = asset?.gallery?.figures?.length ? asset.gallery.figures : null;
  const opened = figures ? Math.max(0, figures.findIndex((f) => bareUploadPath(f.path) === bareUploadPath(path))) : 0;
  const [chosen, setChosen] = useState<number | null>(null);
  const count = figures?.length ?? 1;
  const many = count > 1;
  const at = figures ? (chosen ?? opened) : 0;
  const single: Figure = {
    path, title: asset?.title, caption: asset?.caption, source: asset?.source, source_url: asset?.source_url,
    license: asset?.license, modality_label: asset?.modality_label, width: asset?.width, height: asset?.height,
  };
  const shown = figures ? figures[at] : single;
  // The words written beside the tapped picture belong to it, not to the others.
  const mine = !figures || at === opened;
  const label = mine ? (alt || "").trim() : "";
  const title = shown.title || label;
  const description = shown.caption || (mine ? asset?.alt_text : "") || (title === label ? "" : label);
  const where = [shown.modality_label, shown.section_title].filter(Boolean).join(" · ");
  const hasPanel = !!(title || description || shown.source || where);
  const [described, setDescribed] = useState(true);
  const [strip, setStrip] = useState(true);
  const step = (by: number) => { if (many) setChosen((at + by + count) % count); };
  // Kept in a collection, as on the website; not a question's picture mid-session.
  const saveId = attemptId ? null : figures ? shown.id : asset?.id;

  const list = useRef<FlatList<Figure>>(null);
  useEffect(() => {
    if (many && strip) list.current?.scrollToIndex({ index: at, viewPosition: 0.5, animated: true });
  }, [at, many, strip]);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={["portrait", "landscape"]}>
      <GestureHandlerRootView style={[st.root, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={st.bar}>
          {hasPanel ? (
            <Pressable onPress={() => setDescribed((v) => !v)} style={[st.tool, described && st.toolOn]} accessibilityRole="button" accessibilityState={{ selected: described }}>
              <Text style={st.toolText}>Description</Text>
            </Pressable>
          ) : null}
          {many ? (
            <View style={st.steps}>
              <Pressable onPress={() => step(-1)} hitSlop={6} style={st.stepBtn} accessibilityRole="button" accessibilityLabel="Previous figure">
                <Icon name="left" size={20} color={INK} />
              </Pressable>
              <Text style={st.count}>{at + 1} of {count}</Text>
              <Pressable onPress={() => step(1)} hitSlop={6} style={st.stepBtn} accessibilityRole="button" accessibilityLabel="Next figure">
                <Icon name="right" size={20} color={INK} />
              </Pressable>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          {saveId ? <SaveButton key={saveId} kind="images" id={saveId} color={INK} /> : null}
          <Pressable onPress={onClose} hitSlop={8} style={st.close} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="x" size={22} color={INK} />
          </Pressable>
        </View>

        {described && hasPanel ? (
          <ScrollView style={st.desc} contentContainerStyle={st.descIn}>
            {title ? <Text style={st.descTitle}>{title}</Text> : null}
            {where ? <Text style={st.where}>{where}</Text> : null}
            {description ? <Text style={st.descText}>{description}</Text> : null}
            {shown.source ? (
              <Text style={st.source}>
                Source: {shown.source_url
                  ? <Text style={st.link} onPress={() => Linking.openURL(shown.source_url as string).catch(() => {})}>{shown.source}</Text>
                  : shown.source}
                {shown.license ? ` · ${shown.license}` : ""}
              </Text>
            ) : null}
          </ScrollView>
        ) : null}

        <Stage key={shown.path} figure={shown} given={mine ? aspect : undefined} attemptId={attemptId} label={title} onStep={many ? step : undefined} />

        {many && figures ? (
          <View style={st.stripWrap}>
            <Pressable onPress={() => setStrip((v) => !v)} style={st.stripToggle} accessibilityRole="button" accessibilityState={{ expanded: strip }}>
              <View style={strip ? undefined : { transform: [{ rotate: "180deg" }] }}><Icon name="down" size={16} color={MUTED} /></View>
              <Text style={st.stripTitle} numberOfLines={1}>{asset?.gallery?.article_title || "Figures"}</Text>
            </Pressable>
            {strip ? (
              <FlatList
                ref={list}
                horizontal
                data={figures}
                keyExtractor={(f, i) => String(f.id ?? `${i}:${f.path}`)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 12, gap: THUMB_GAP }}
                getItemLayout={(_, i) => ({ length: THUMB + 4, offset: 12 + i * (THUMB + 4 + THUMB_GAP), index: i })}
                renderItem={({ item, index }) => (
                  <Pressable onPress={() => setChosen(index)} style={[st.thumb, index === at && st.thumbOn]} accessibilityRole="button"
                    accessibilityLabel={item.title || `Figure ${index + 1}`} accessibilityState={{ selected: index === at }}>
                    <Thumb path={item.path} attemptId={attemptId} size={THUMB} />
                  </Pressable>
                )}
              />
            ) : null}
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

/** An AI Mode figure opened full screen (components/AiFigures): its PNG,
 * zoomed and moved as any figure is, with its title and what it shows
 * above it. `src` is the PNG as a data: URL; `aspect` its width over height. */
export function DrawnFigureViewer({ src, title, alt, aspect, onClose }: {
  src: string; title?: string | null; alt?: string | null; aspect: number; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const heading = (title || "").trim();
  const said = (alt || "").trim();
  const [described, setDescribed] = useState(true);
  const figure: Figure = { path: "", src, title: heading };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={["portrait", "landscape"]}>
      <GestureHandlerRootView style={[st.root, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={st.bar}>
          {heading || said ? (
            <Pressable onPress={() => setDescribed((v) => !v)} style={[st.tool, described && st.toolOn]} accessibilityRole="button" accessibilityState={{ selected: described }}>
              <Text style={st.toolText}>Description</Text>
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          <Pressable onPress={onClose} hitSlop={8} style={st.close} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="x" size={22} color={INK} />
          </Pressable>
        </View>
        {described && (heading || said) ? (
          <ScrollView style={st.desc} contentContainerStyle={st.descIn}>
            {heading ? <Text style={st.descTitle}>{heading}</Text> : null}
            {said ? <Text style={st.descText}>{said}</Text> : null}
          </ScrollView>
        ) : null}
        <Stage key={src} figure={figure} given={aspect} label={said || heading} />
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The picture on screen: fitted to the room it has, zoomed and moved with
 * the fingers, and swiped sideways to the next figure when not zoomed.
 * `given`: its shape from the opener, while the figure has no size of its own. */
function Stage({ figure, given, attemptId, label, onStep }: {
  figure: Figure; given?: number; attemptId?: number | null; label: string; onStep?: (by: number) => void;
}) {
  const colors = useColors();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const uri = figure.src || uploadUrl(figure.path, attemptId) || "";
  const vector = !figure.src && isVector(figure.path);
  const moving = !figure.src && isMoving(figure.path);
  const svg = useSvg(vector ? uri : "");
  const [learnt, setLearnt] = useState<number | null>(null);
  const known = figure.width && figure.height ? figure.width / figure.height : given || null;
  // A video is never loaded here (the app has no player), so its box is the shape
  // the server gave it (or the opener did), or 16:9 when none was given
  // (lib/pictureShape).
  const ratio = vector ? (svg.drawn ? svg.ratio : null) : moving ? clipShape(figure.path, known) : learnt ?? known;
  const PAD = 10;
  const W = Math.max(0, box.w - 2 * PAD);
  const H = Math.max(0, box.h - 2 * PAD);
  const fit = W > 0 && H > 0 ? (ratio ? (W / H > ratio ? { w: H * ratio, h: H } : { w: W, h: W / ratio }) : { w: W, h: H }) : null;
  const pw = fit?.w ?? 0;
  const ph = fit?.h ?? 0;
  const bw = box.w;
  const bh = box.h;

  const scale = useSharedValue(1);
  const start = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const slide = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  // How far a picture zoomed by s may move before its edge leaves the screen's.
  const room = (size: number, space: number, s: number) => { "worklet"; return Math.max(0, (size * s - space) / 2); };
  const clamp = (v: number, m: number) => { "worklet"; return Math.min(m, Math.max(-m, v)); };
  const fitBack = () => { "worklet"; scale.set(withTiming(1)); tx.set(withTiming(0)); ty.set(withTiming(0)); };

  const pinch = Gesture.Pinch()
    .onStart(() => { start.set(scale.get()); sx.set(tx.get()); sy.set(ty.get()); })
    .onUpdate((e) => {
      // Zoom on the point between the fingers.
      const s = Math.min(MAX_ZOOM, Math.max(1, start.get() * e.scale));
      const fx = e.focalX - bw / 2;
      const fy = e.focalY - bh / 2;
      const k = s / start.get();
      scale.set(s);
      tx.set(clamp(fx - (fx - sx.get()) * k, room(pw, bw, s)));
      ty.set(clamp(fy - (fy - sy.get()) * k, room(ph, bh, s)));
    })
    .onEnd(() => {
      const on = scale.get() > 1.05;
      if (!on) fitBack();
      scheduleOnRN(setZoomed, on);
    });

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => { sx.set(tx.get()); sy.set(ty.get()); })
    .onUpdate((e) => {
      const s = scale.get();
      if (s > 1.05) {
        tx.set(clamp(sx.get() + e.translationX, room(pw, bw, s)));
        ty.set(clamp(sy.get() + e.translationY, room(ph, bh, s)));
      } else if (onStep) {
        slide.set(e.translationX);
      }
    })
    .onEnd((e) => {
      const s = scale.get();
      if (s > 1.05) {
        const mx = room(pw, bw, s);
        const my = room(ph, bh, s);
        tx.set(withDecay({ velocity: e.velocityX, clamp: [-mx, mx] }));
        ty.set(withDecay({ velocity: e.velocityY, clamp: [-my, my] }));
        return;
      }
      // Only a clearly sideways swipe steps the figures, as on the website.
      const dx = e.translationX;
      const dy = e.translationY;
      if (onStep && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) scheduleOnRN(onStep, dx < 0 ? 1 : -1);
      else slide.set(withTiming(0));
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((e) => {
      if (scale.get() > 1.05) {
        fitBack();
        scheduleOnRN(setZoomed, false);
        return;
      }
      const fx = e.x - bw / 2;
      const fy = e.y - bh / 2;
      scale.set(withTiming(TAP_ZOOM));
      tx.set(withTiming(clamp(fx * (1 - TAP_ZOOM), room(pw, bw, TAP_ZOOM))));
      ty.set(withTiming(clamp(fy * (1 - TAP_ZOOM), room(ph, bh, TAP_ZOOM))));
      scheduleOnRN(setZoomed, true);
    });

  const gesture = Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan));
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() + slide.get() }, { translateY: ty.get() }, { scale: scale.get() / SHARP }],
  }));

  const toggleZoom = () => {
    if (zoomed) {
      scale.set(withTiming(1));
      tx.set(withTiming(0));
      ty.set(withTiming(0));
      setZoomed(false);
    } else {
      scale.set(withTiming(TAP_ZOOM));
      setZoomed(true);
    }
  };

  const w = pw * SHARP;
  const h = ph * SHARP;
  // A video plays in the phone's browser view when its box is pressed.
  const picture = moving ? <ClipBox width={w} height={h} path={figure.path} attemptId={attemptId} />
    : vector ? (svg.drawn ? <View style={{ width: w, height: h, backgroundColor: "#fff" /* drawn on white, as on the website */ }}><SvgPicture drawn={svg.drawn} width={w} height={h} /></View> : null)
    : (
      <Image source={{ uri, headers: pictureHeaders(uri) }} style={{ width: w, height: h }} contentFit="contain" accessibilityIgnoresInvertColors
        onLoad={(e) => { if (e.source?.width && e.source?.height) setLearnt(e.source.width / e.source.height); }} />
    );

  return (
    <View style={st.stage} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <GestureDetector gesture={gesture}>
        <View style={st.stageIn} collapsable={false} accessible accessibilityRole="image" accessibilityLabel={label || "Figure"}>
          {/* A drawing that can't be had says so, as it does in the page. */}
          {fit && vector && svg.failed ? <Unavailable style={[st.failed, { backgroundColor: colors.fill, width: pw, height: ph }]} onRetry={svg.retry} />
            : fit ? <Animated.View style={[{ width: w, height: h }, moved]}>{picture}</Animated.View> : null}
        </View>
      </GestureDetector>
      <Pressable onPress={toggleZoom} style={st.zoomBtn} accessibilityRole="button" accessibilityLabel={zoomed ? "Fit to screen" : "Zoom in"}
        accessibilityState={{ selected: zoomed }}>
        <Icon name="search" size={20} color={INK} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  // Its ground is the palette's fill (Stage), so Unavailable's themed words read on it.
  failed: { borderRadius: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  tool: { height: 34, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", justifyContent: "center" },
  toolOn: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.5)" },
  toolText: { color: INK, fontWeight: "600", fontSize: 13.5 },
  steps: { flexDirection: "row", alignItems: "center", gap: 2 },
  stepBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  count: { color: MUTED, fontSize: 13, fontVariant: ["tabular-nums"], letterSpacing: 0.3 },
  close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  desc: { maxHeight: "34%", borderBottomWidth: 1, borderBottomColor: LINE },
  descIn: { padding: 14, gap: 6 },
  descTitle: { color: INK, fontSize: 16.5, fontWeight: "700" },
  where: { color: MUTED, fontSize: 13 },
  descText: { color: SOFT, fontSize: 14.5, lineHeight: 23 },
  source: { color: MUTED, fontSize: 13, lineHeight: 19 },
  link: { color: "#93c5fd", textDecorationLine: "underline" },
  stage: { flex: 1, overflow: "hidden" },
  stageIn: { flex: 1, alignItems: "center", justifyContent: "center" },
  zoomBtn: { position: "absolute", right: 12, bottom: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center" },
  stripWrap: { borderTopWidth: 1, borderTopColor: LINE, paddingBottom: 8 },
  stripToggle: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 34 },
  stripTitle: { flex: 1, color: MUTED, fontSize: 13, fontWeight: "600" },
  thumb: { borderWidth: 2, borderColor: "transparent", borderRadius: 6, overflow: "hidden" },
  thumbOn: { borderColor: "#ffffff" },
});
