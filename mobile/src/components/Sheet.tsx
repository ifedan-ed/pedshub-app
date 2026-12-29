// A panel that slides up over the screen, with its title and a close button:
// the session's tools, an article's contents, a deck's actions.
import { useCallback, useRef, type ReactNode } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useColors } from "@/lib/theme";
import { Icon } from "./Icon";
import { KeyboardRoom } from "./KeyboardRoom";

/** One popup after another. iOS shows one at a time and never shows one asked
 * for while another is still closing (it stays invisible, and stuck), so
 * there `then` waits for the closing one's `closed` (its Modal's onDismiss,
 * iOS only), or a moment, should that not come. Android opens it at once. */
export function useAfterClose() {
  const next = useRef<(() => void) | null>(null);
  const closed = useCallback(() => {
    const fn = next.current;
    next.current = null;
    fn?.();
  }, []);
  const then = useCallback((fn: () => void) => {
    if (Platform.OS !== "ios") return fn();
    next.current = fn;
    setTimeout(() => { if (next.current === fn) closed(); }, 700);
  }, [closed]);
  return { then, closed };
}

export function Sheet({ open, title, onClose, onClosed, children, tall }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; tall?: boolean;
  /** Once it has gone from the screen (iOS; see useAfterClose). */
  onClosed?: () => void;
}) {
  const st = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} onDismiss={onClosed} statusBarTranslucent>
      <KeyboardRoom>
        <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel={`Close ${title}`} />
        <View style={[st.panel, tall && st.tall, { paddingBottom: Math.max(insets.bottom, 14), paddingLeft: insets.left, paddingRight: insets.right }]}>
          <View style={st.head}>
            <Text style={st.title} numberOfLines={1}>{title}</Text>
            <Pressable onPress={onClose} style={st.close} accessibilityRole="button" accessibilityLabel={`Close ${title}`}>
              <Icon name="x" size={22} />
            </Pressable>
          </View>
          {children}
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

/** A row in a sheet that lists things to do. */
export function SheetAction({ icon, label, onPress, danger }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onPress: () => void; danger?: boolean }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.action, pressed && { backgroundColor: colors.bg }]} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={22} color={danger ? colors.danger : colors.primary} />
      <Text style={[st.actionText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim },
  panel: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  tall: { height: "88%" },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 8, paddingTop: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "800" },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  action: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingHorizontal: 18 },
  actionText: { color: colors.text, fontSize: 16.5, fontWeight: "600" },
}));
