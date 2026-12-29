// The Listen player, docked at the foot of the article screen (the website's
// ListenPlayer bar). Not a modal: it never stands in the way of the
// Contents sheet or the figure viewer, and the text being read stays in
// sight above it.
//
// - Phone (narrower than WIDE): a compact bar (play or pause, the section
//   and where it is, ±10 s, close) that opens in place, upward, into the
//   whole player: the seek bar, the transport, the speeds and mute. Closed,
//   the section and its line are one button for a screen reader (its name
//   is what they say, its hint the player's name), and Try again is a
//   button of its own under it.
// - iPad and any window WIDE or wider (split view too): one bar of two rows,
//   as the website's desktop: the transport, the section, mute, the speed
//   and close, then the seek bar. The speed is one chip showing it (the
//   website's <select>), which opens a row of the six under the bar's first
//   row, so the section's title always has at least TITLE_MIN: an iPad mini
//   in portrait or a Split View half has room for it too. It follows the
//   window as it changes.
// - The line under the title (the section, the end, preparing, an error)
//   wraps rather than being cut, as the website's; only the title is cut
//   to one line.
//
// Every word on it is the admin's (Settings → Listen, GET /listen/config
// `copy`); beyond that only numbers: times, speeds, the 10 in the skips.
// No volume slider: the phone's own buttons are the volume (as the website
// on an iPhone); mute is in the full player.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/Icon";
import { tap } from "@/components/ui";
import type { ListenCopy } from "@/lib/listen/config";
import type { EngineState } from "@/lib/listen/engine";
import { reduceMotion } from "@/lib/listen/motion";
import { fill } from "@/lib/listen/plan";
import { makeStyles, useColors } from "@/lib/theme";
import { SeekBar } from "./SeekBar";

/** From this window width (points) the player is one wide bar. */
export const WIDE = 640;
/** Forward 10 s shows on the compact bar from this width. */
const ROOMY = 360;
/** The wide bar's section title and line are never narrower than this (points). */
const TITLE_MIN = 160;

export type DockActions = {
  toggle(): void; previous(): void; next(): void; skip(seconds: number): void;
  preview(seconds: number): void; commit(seconds: number): void; retry(): void;
  changeSpeed(speed: number): void; setMuted(muted: boolean): void; close(): void;
};

function Round({ icon, label, onPress, size = 40, disabled, primary, expanded, testID }: {
  icon: IconName; label: string; onPress: () => void; size?: number; disabled?: boolean; primary?: boolean; expanded?: boolean; testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      disabled={disabled}
      hitSlop={Math.max(0, (44 - size) / 2)}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={!!disabled}
      aria-expanded={expanded}
      testID={testID}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" },
        primary && { backgroundColor: colors.primary },
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Icon name={icon} size={primary ? Math.round(size * 0.46) : 22} color={primary ? colors.onFill : colors.text} />
    </Pressable>
  );
}

/** The pulsing dot of "Preparing audio…" (still when motion is reduced). */
function Dot() {
  const st = useStyles();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion()) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.3, duration: 600, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(opacity, { toValue: 1, duration: 600, useNativeDriver: Platform.OS !== "web" }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[st.dot, { opacity }]} />;
}

export function ListenDock({ state, title, sections, copy, speeds, actions, bottom, onHeight }: {
  state: EngineState;
  /** The section being read. */
  title: string;
  /** How many sections are read. */
  sections: number;
  copy: ListenCopy;
  speeds: number[];
  actions: DockActions;
  /** Points above the bottom of its parent (the safe area, or the plan's bar). */
  bottom: number;
  /** Its height, for the list's padding and the following band. */
  onHeight: (height: number) => void;
}) {
  const colors = useColors();
  const st = useStyles();
  const insets = useSafeAreaInsets();
  const width = useWindowDimensions().width - insets.left - insets.right;
  const wide = width >= WIDE;
  const [open, setOpen] = useState(false);
  const [speedsOpen, setSpeedsOpen] = useState(false);
  const { status, at, place, dragging, preparing, played, speed, muted, problem } = state;
  const playing = status === "playing";

  let line = fill(copy.section_of, { n: at.section + 1, total: sections });
  if (status === "done") line = copy.finished;
  if (status === "error") line = copy[problem] || copy.error_failed;
  const preparingText = played || status === "waiting" ? copy.preparing_rest || copy.preparing : copy.preparing;
  const shownTime = dragging ?? place.time;
  const total = Math.max(place.total, shownTime, 0);
  const share = sections ? Math.min(1, (at.section + (total > 0 ? Math.min(1, shownTime / total) : 0)) / sections) : 0;

  // VoiceOver hears an error, the end and "preparing" once each (TalkBack
  // has the live region on the line).
  const said = useRef("");
  const news = status === "error" ? line : status === "done" ? copy.finished : preparing ? preparingText : "";
  useEffect(() => {
    if (!news || news === said.current) return;
    said.current = news;
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(news);
  }, [news]);
  useEffect(() => { if (!news) said.current = ""; }, [news]);

  const playLabel = playing ? copy.pause : copy.play;
  const shownLine = preparing ? preparingText : line;
  const retry = status === "error" ? (
    <Pressable onPress={() => { tap(); actions.retry(); }} accessibilityRole="button" accessibilityLabel={copy.retry} hitSlop={10} testID="listen-retry">
      <Text style={st.retry}>{copy.retry}</Text>
    </Pressable>
  ) : null;
  // The line wraps (no numberOfLines), as the website's: an error is read
  // whole, and "The rest of the article is being prepared…" too.
  const lineText = (
    <View style={st.lineRow}>
      {preparing ? <Dot /> : null}
      <Text style={[st.line, status === "error" && !preparing && st.error]} testID="listen-line">{shownLine}</Text>
    </View>
  );
  const titleText = <Text style={st.title} numberOfLines={1} testID="listen-title">{title}</Text>;
  // The full player's and the wide bar's: plain text a screen reader reads
  // item by item, the line a live region (TalkBack; VoiceOver is told above).
  const what = (
    <>
      {titleText}
      <View style={st.lineRow} accessibilityLiveRegion="polite">
        {lineText}
        {retry}
      </View>
    </>
  );
  const transport = (main: number) => (
    <View style={st.transport}>
      <Round icon="previous" label={copy.previous} onPress={actions.previous} />
      <Round icon="back10" label={copy.back} onPress={() => actions.skip(-10)} />
      <Round icon={playing ? "pause" : "play"} label={playLabel} onPress={actions.toggle} size={main} primary testID="listen-toggle" />
      <Round icon="forward10" label={copy.forward} onPress={() => actions.skip(10)} />
      <Round icon="next" label={copy.next} onPress={actions.next} disabled={at.section + 1 >= sections} />
    </View>
  );
  const speedChips = (after?: () => void) => (
    <View style={st.speeds} accessibilityLabel={copy.speed} {...(Platform.OS === "web" ? { role: "group" } : {})} testID="listen-speeds">
      {speeds.map((r) => (
        <Pressable key={r} onPress={() => { tap(); actions.changeSpeed(r); after?.(); }}
          accessibilityRole="button" aria-selected={r === speed} accessibilityLabel={`${r}×`}
          style={[st.speed, r === speed && st.speedOn]} hitSlop={4}>
          <Text style={[st.speedText, r === speed && st.speedTextOn]}>{`${r}×`}</Text>
        </Pressable>
      ))}
    </View>
  );
  const mute = (
    <Pressable onPress={() => { tap(); actions.setMuted(!muted); }} accessibilityRole="button"
      accessibilityLabel={muted ? copy.unmute : copy.mute} aria-selected={muted}
      style={st.iconBtn} hitSlop={2} testID="listen-mute">
      <Icon name={muted ? "muted" : "speaker"} size={22} color={colors.text} />
    </Pressable>
  );
  const close = <Round icon="x" label={copy.close} onPress={actions.close} testID="listen-close" />;
  // The wide bar's speed: the one now, opening the six (the website's select).
  const speedButton = (
    <Pressable onPress={() => { tap(); setSpeedsOpen((v) => !v); }} accessibilityRole="button"
      accessibilityLabel={copy.speed} accessibilityValue={{ text: `${speed}×` }} aria-expanded={speedsOpen}
      style={[st.speed, st.speedOne, speedsOpen && st.speedOn]} hitSlop={6} testID="listen-speed">
      <Text style={[st.speedText, speedsOpen && st.speedTextOn]}>{`${speed}×`}</Text>
    </Pressable>
  );
  const seek = (
    <SeekBar time={shownTime} total={total} label={copy.seek} onPreview={actions.preview} onCommit={actions.commit} onSkip={actions.skip} />
  );
  const progress = (
    <View style={st.progress} accessibilityRole="progressbar" accessibilityLabel={copy.article_position}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} testID="listen-progress">
      <View style={[st.progressFill, { width: `${share * 100}%` }]} />
    </View>
  );

  const layout = (e: LayoutChangeEvent) => onHeight(e.nativeEvent.layout.height);
  // At most 760 pt wide, centred, on a wide window (the website's desktop bar).
  const side = wide ? Math.max(12, (width - 760) / 2) : 12;
  const frame = [st.dock, { bottom, left: side, right: side }];

  if (wide) {
    return (
      <View style={frame} onLayout={layout} accessibilityLabel={copy.player} onMagicTap={actions.toggle} testID="listen-dock">
        {progress}
        <View style={st.wideRow}>
          {transport(48)}
          <View style={[st.what, st.whatWide]}>{what}</View>
          {mute}
          {speedButton}
          {close}
        </View>
        {speedsOpen ? <View style={st.wideSpeeds}>{speedChips(() => setSpeedsOpen(false))}</View> : null}
        <View style={st.seekRow}>{seek}</View>
      </View>
    );
  }

  if (open) {
    return (
      <View style={frame} onLayout={layout} accessibilityLabel={copy.player} onMagicTap={actions.toggle} testID="listen-dock">
        {progress}
        <View style={st.openHead}>
          <View style={st.what}>{what}</View>
          <Round icon="down" label={copy.player} onPress={() => setOpen(false)} expanded testID="listen-expand" />
          {close}
        </View>
        <View style={st.seekRow}>{seek}</View>
        <View style={st.openTransport}>{transport(56)}</View>
        <View style={st.openFoot}>
          {speedChips()}
          {mute}
        </View>
      </View>
    );
  }

  return (
    <View style={frame} onLayout={layout} accessibilityLabel={copy.player} onMagicTap={actions.toggle} testID="listen-dock">
      {progress}
      <View style={st.compact}>
        <Round icon={playing ? "pause" : "play"} label={playLabel} onPress={actions.toggle} size={44} primary testID="listen-toggle" />
        <View style={[st.what, st.whatCompact]}>
          {/* One button that opens the player: a screen reader hears what
              it shows (its name replaces its children's), the player's name
              as its hint, and its changes (TalkBack's live region). */}
          <Pressable style={st.expander} onPress={() => { tap(); setOpen(true); }} accessibilityRole="button"
            accessibilityLabel={`${title}, ${shownLine}`} accessibilityHint={copy.player} aria-expanded={false}
            accessibilityLiveRegion="polite" testID="listen-expand">
            {titleText}
            {lineText}
          </Pressable>
          {/* Its own button, under the line rather than inside the expander,
              so it can be reached and pressed and the error has the width. */}
          {retry ? <View style={st.retryRow}>{retry}</View> : null}
        </View>
        <Round icon="back10" label={copy.back} onPress={() => actions.skip(-10)} />
        {width >= ROOMY ? <Round icon="forward10" label={copy.forward} onPress={() => actions.skip(10)} /> : null}
        {close}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  dock: {
    position: "absolute",
    // No overflow clipping here: on iPhone it would clip the shadow too. The
    // hairline clips itself to the rounded top instead.
    backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border,
    // Stronger than theme.shadow: it floats over the text (the website's 0 8px 28px).
    shadowColor: colors.shadow, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  progress: { height: 3, backgroundColor: colors.border, borderTopLeftRadius: 13, borderTopRightRadius: 13, overflow: "hidden" },
  progressFill: { height: 3, backgroundColor: colors.primary },
  compact: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  what: { flex: 1, minWidth: 0, paddingHorizontal: 6, justifyContent: "center", minHeight: 44 },
  whatWide: { minWidth: TITLE_MIN },
  whatCompact: { paddingHorizontal: 0 },
  expander: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  retryRow: { flexDirection: "row", paddingHorizontal: 6, paddingBottom: 2 },
  title: { color: colors.text, fontSize: 14.5, fontWeight: "700" },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", flexShrink: 1, minWidth: 0 },
  line: { color: colors.muted, fontSize: 13, flexShrink: 1 },
  error: { color: colors.danger },
  retry: { color: colors.primary, fontSize: 13, fontWeight: "700", paddingVertical: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  transport: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  speeds: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  speed: { minWidth: 44, height: 32, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  speedOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  speedText: { color: colors.muted, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  speedTextOn: { color: colors.primary },
  speedOne: { minWidth: 56, flexShrink: 0 },
  wideSpeeds: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 10, paddingTop: 6 },
  seekRow: { paddingHorizontal: 12, paddingBottom: 8 },
  openHead: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingTop: 8 },
  openTransport: { alignItems: "center", paddingVertical: 4 },
  openFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  wideRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingTop: 8 },
}));
