// Small shared pieces in PedsHub's style: buttons, chips, a segmented
// control, cards, section titles, empty and error states, and the toast that
// confirms a tap.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import * as Haptics from "expo-haptics";

import { gutter, makeStyles, radius, shadow, useColors, type Palette } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

export function tap() {
  Haptics.selectionAsync().catch(() => {});
}

type Kind = "primary" | "quiet" | "outline" | "danger" | "success";

// Each kind of button's box and words, built once per scheme.
const useLooks = makeStyles((colors: Palette): Record<Kind, { box: ViewStyle; text: string }> => ({
  primary: { box: { backgroundColor: colors.primary, borderColor: colors.primary }, text: colors.onFill },
  quiet: { box: { backgroundColor: colors.card, borderColor: colors.border }, text: colors.text },
  outline: { box: { backgroundColor: "transparent", borderColor: colors.primary }, text: colors.primary },
  danger: { box: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBd }, text: colors.danger },
  success: { box: { backgroundColor: colors.ok, borderColor: colors.ok }, text: colors.onFill },
}));

export function Button({ label, icon, kind = "quiet", onPress, disabled, busy, small, style, testID, accessibilityLabel }: {
  label: string; icon?: IconName; kind?: Kind; onPress?: () => void; disabled?: boolean; busy?: boolean; small?: boolean;
  style?: StyleProp<ViewStyle>; testID?: string;
  /** What a screen reader says, when it is more than the label (Listen's "Listen to this article"). */
  accessibilityLabel?: string;
}) {
  const st = useUiStyles();
  const look = useLooks()[kind];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      disabled={disabled || busy}
      onPress={() => { tap(); onPress?.(); }}
      style={({ pressed }) => [st.btn, small && st.btnSmall, look.box, (disabled || busy) && { opacity: 0.55 }, pressed && { opacity: 0.85 }, style]}
    >
      {busy ? <ActivityIndicator color={look.text} /> : icon ? <Icon name={icon} size={small ? 18 : 20} color={look.text} /> : null}
      <Text style={[st.btnText, small && { fontSize: 14.5 }, { color: look.text }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, icon, onPress, count }: { label: string; on?: boolean; icon?: IconName; onPress?: () => void; count?: number }) {
  const colors = useColors();
  const st = useUiStyles();
  return (
    <Pressable onPress={() => { tap(); onPress?.(); }} style={[st.chip, on && st.chipOn]} accessibilityRole="button" accessibilityState={{ selected: !!on }}>
      {icon ? <Icon name={icon} size={16} color={on ? colors.primary : colors.muted} /> : null}
      <Text style={[st.chipText, on && { color: colors.primary }]}>{label}</Text>
      {count != null ? <Text style={[st.chipCount, on && { color: colors.primary }]}>{count.toLocaleString()}</Text> : null}
    </Pressable>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const colors = useColors();
  const st = useUiStyles();
  return (
    <View style={st.seg}>
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => { if (v !== value) { tap(); onChange(v); } }} style={[st.segBtn, v === value && st.segOn]}
          accessibilityRole="button" accessibilityState={{ selected: v === value }}>
          <Text style={[st.segText, v === value && { color: colors.text }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Card({ children, style, onPress, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string }) {
  const st = useUiStyles();
  if (onPress) {
    return <Pressable testID={testID} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [st.card, pressed && { opacity: 0.9 }, style]}>{children}</Pressable>;
  }
  return <View testID={testID} style={[st.card, style]}>{children}</View>;
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const st = useUiStyles();
  return (
    <View style={st.sec}>
      <Text style={st.secTitle}>{title}</Text>
      {right}
    </View>
  );
}

export function Empty({ title, text, icon }: { title: string; text?: string; icon?: IconName }) {
  const colors = useColors();
  const st = useUiStyles();
  return (
    <View style={st.empty}>
      {icon ? <Icon name={icon} size={34} color={colors.subtle} /> : null}
      <Text style={st.emptyTitle}>{title}</Text>
      {text ? <Text style={st.emptyText}>{text}</Text> : null}
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const st = useUiStyles();
  return (
    <View style={st.err}>
      <Text style={st.errText}>{message}</Text>
      {onRetry ? <Button small label="Try again" icon="refresh" onPress={onRetry} style={{ alignSelf: "flex-start", marginTop: 10 }} /> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const colors = useColors();
  return (
    <View style={{ padding: 40, alignItems: "center", gap: 10 }}>
      <ActivityIndicator color={colors.primary} />
      {label ? <Text style={{ color: colors.muted }}>{label}</Text> : null}
    </View>
  );
}

// --- toasts ----------------------------------------------------------------

type ToastFn = (message: string, opts?: { error?: boolean }) => void;
const ToastContext = createContext<ToastFn>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastHost({ children }: { children: ReactNode }) {
  const st = useUiStyles();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<ToastFn>((text, opts) => {
    setMsg({ text, error: opts?.error });
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), 2800);
    if (opts?.error) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  }, [opacity]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View pointerEvents="none" style={[st.toast, msg.error && st.toastErr, { opacity }]}>
          <Text style={[st.toastText, msg.error && st.toastErrText]}>{msg.text}</Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const useUiStyles = makeStyles((colors) => StyleSheet.create({
  btn: { minHeight: 50, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  btnSmall: { minHeight: 40, borderRadius: 10, paddingHorizontal: 12 },
  btnText: { fontSize: 16, fontWeight: "700" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipText: { color: colors.muted, fontWeight: "600", fontSize: 14.5 },
  chipCount: { color: colors.subtle, fontWeight: "700", fontSize: 13 },
  seg: { flexDirection: "row", backgroundColor: colors.strong, borderRadius: 12, padding: 3, gap: 3 },
  segBtn: { flex: 1, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: colors.raised, ...shadow(colors) },
  segText: { color: colors.muted, fontWeight: "700", fontSize: 14.5 },
  card: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.line, padding: 14, ...shadow(colors) },
  sec: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: gutter, marginTop: 22, marginBottom: 10 },
  secTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  empty: { alignItems: "center", padding: 30, gap: 8 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  emptyText: { color: colors.muted, fontSize: 14.5, textAlign: "center", lineHeight: 20 },
  err: { margin: gutter, padding: 14, borderRadius: 12, backgroundColor: colors.wrongBg, borderWidth: 1, borderColor: colors.wrongBd },
  errText: { color: colors.wrongFg, fontSize: 15 },
  toast: { position: "absolute", bottom: 100, left: 20, right: 20, backgroundColor: colors.navy, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16, alignItems: "center" },
  toastErr: { backgroundColor: colors.danger },
  toastErrText: { color: colors.onFill },
  toastText: { color: colors.onNavy, fontSize: 15, fontWeight: "600", textAlign: "center" },
}));
