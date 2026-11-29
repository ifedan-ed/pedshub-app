// Small pieces the lab screens share, in the app's own look: a chip with a
// 44-point target (the app's Chip is 38), a list of links, a closed block,
// a heading, an error line and the previous/next control of a sequence.
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, type Href } from "expo-router";

import { Icon } from "@/components/Icon";
import { tap } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";

export function LabChip({ label, on, onPress, disabled, testID }: {
  label: string; on?: boolean; onPress: () => void; disabled?: boolean; testID?: string;
}) {
  const colors = useColors();
  const st = useStyles();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} testID={testID}
      style={({ pressed }) => [st.chip, on && st.chipOn, disabled && st.chipOff, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      <Text style={[st.chipText, on && { color: colors.primary }, disabled && { color: colors.subtle }]}>{label}</Text>
    </Pressable>
  );
}

/** A row of chips that wraps. */
export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  const st = useStyles();
  return <View style={st.chips} accessibilityLabel={label}>{children}</View>;
}

/** A small heading over a part of a screen. */
export function LabHeading({ children }: { children: ReactNode }) {
  const st = useStyles();
  return <Text style={st.heading} accessibilityRole="header">{children}</Text>;
}

/** A list of links in a card, each row a 44-point target with its own note at the right. */
export function LinkList({ items, label, push = true }: {
  items: { key: string; label: string; href: string; note?: string; current?: boolean }[];
  label?: string;
  /** Replace the screen in view instead (moving within one sequence). */
  push?: boolean;
}) {
  const colors = useColors();
  const st = useStyles();
  if (!items.length) return null;
  return (
    <View style={st.card} accessibilityLabel={label}>
      {items.map((it, i) => (
        <Pressable key={it.key} disabled={it.current} onPress={() => { tap(); (push ? router.push : router.replace)(it.href as Href); }}
          style={({ pressed }) => [st.link, i > 0 && st.linkLine, pressed && { opacity: 0.7 }]}
          accessibilityRole="link" accessibilityState={{ selected: !!it.current }}>
          <Text style={[st.linkText, it.current && st.linkHere]}>{it.label}</Text>
          {it.note ? <Text style={st.linkNote}>{it.note}</Text> : null}
          {!it.current ? <Icon name="right" size={16} color={colors.subtle} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** A block closed until tapped (the website's <details>). */
export function Closed({ title, children, testID }: { title: string; children: ReactNode; testID?: string }) {
  const colors = useColors();
  const st = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} style={st.closedHead} accessibilityRole="button"
        accessibilityState={{ expanded: open }} testID={testID}>
        <Text style={st.dt}>{title}</Text>
        <Icon name={open ? "up" : "down"} size={16} color={colors.muted} />
      </Pressable>
      {open ? <View style={st.closedBody}>{children}</View> : null}
    </View>
  );
}

/** One line saying what is wrong, in the app's error colours, read out when it appears. */
export function LabError({ message }: { message: string }) {
  const st = useStyles();
  return (
    <View style={st.err} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={st.errText}>{message}</Text>
    </View>
  );
}

/** Previous and next through a sequence (an operation's steps, a path's stages, a case's steps), with where it is. */
export function StepNav({ index, count, onGo, label }: { index: number; count: number; onGo: (i: number) => void; label: string }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <View style={st.nav} accessibilityLabel={label}>
      <Pressable disabled={index === 0} onPress={() => { tap(); onGo(index - 1); }} style={[st.navBtn, index === 0 && st.navOff]}
        accessibilityRole="button" accessibilityLabel="Previous" accessibilityState={{ disabled: index === 0 }}>
        <Icon name="left" size={18} color={index === 0 ? colors.subtle : colors.primary} />
        <Text style={[st.navText, index === 0 && { color: colors.subtle }]}>Previous</Text>
      </Pressable>
      <Text style={st.navCount} accessibilityLiveRegion="polite">{index + 1} / {count}</Text>
      <Pressable disabled={index === count - 1} onPress={() => { tap(); onGo(index + 1); }} style={[st.navBtn, index === count - 1 && st.navOff]}
        accessibilityRole="button" accessibilityLabel="Next" accessibilityState={{ disabled: index === count - 1 }}>
        <Text style={[st.navText, index === count - 1 && { color: colors.subtle }]}>Next</Text>
        <Icon name="right" size={18} color={index === count - 1 ? colors.subtle : colors.primary} />
      </Pressable>
    </View>
  );
}

/** A label and its value, one per line (the website's <dl>). */
export function Facts({ rows, testID }: { rows: readonly (readonly [string, string])[]; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.card} testID={testID}>
      {rows.map(([k, v], i) => (
        <View key={k} style={[st.fact, i > 0 && st.linkLine]}>
          <Text style={st.factKey}>{k}</Text>
          <Text style={st.factValue}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/** The lab screens' shared styles (a title, the body text, a card, a figure's box) in the phone's scheme. */
export const useLabStyles = makeStyles((colors) => StyleSheet.create({
  title: { color: colors.text, fontSize: 20, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  body: { color: colors.text, fontSize: 15.5, lineHeight: 22 },
  small: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 8 },
  figure: { borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: "hidden", backgroundColor: colors.card },
}));

const useStyles = makeStyles((colors) => StyleSheet.create({
  chip: { maxWidth: "100%", minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipOff: { opacity: 0.55 },
  chipText: { color: colors.muted, fontWeight: "600", fontSize: 14.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  heading: { color: colors.subtle, fontSize: 12.5, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", marginTop: 6 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14 },
  link: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 8 },
  linkLine: { borderTopWidth: 1, borderTopColor: colors.line },
  linkText: { flex: 1, color: colors.primary, fontSize: 15.5, fontWeight: "600" },
  linkHere: { color: colors.text },
  linkNote: { color: colors.subtle, fontSize: 13, fontVariant: ["tabular-nums"] },
  closedHead: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" },
  closedBody: { gap: 8 },
  dt: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  err: { padding: 12, borderRadius: 12, backgroundColor: colors.wrongBg, borderWidth: 1, borderColor: colors.wrongBd },
  errText: { color: colors.wrongFg, fontSize: 15 },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  navBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, minWidth: 96, paddingHorizontal: 10, justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  navOff: { opacity: 0.6 },
  navText: { color: colors.primary, fontSize: 15, fontWeight: "700" },
  navCount: { color: colors.muted, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  fact: { flexDirection: "row", gap: 12, minHeight: 36, alignItems: "center", paddingVertical: 6 },
  factKey: { width: 104, color: colors.muted, fontSize: 14, fontWeight: "600" },
  factValue: { flex: 1, color: colors.text, fontSize: 15, fontVariant: ["tabular-nums"] },
}));
