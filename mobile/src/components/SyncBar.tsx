// A thin bar under the status bar: "Offline · 3 changes waiting" or
// "Syncing 3 changes…"; nothing while no change is waiting. And, until it is
// tapped away, a change the server refused for good — what it was and the
// server's reason. A refused change used to vanish without a word.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOnline } from "@/lib/net";
import { dismissRefused, onChange, pending, refused } from "@/lib/outbox";
import { makeStyles, useColors } from "@/lib/theme";

export function SyncBar() {
  const colors = useColors();
  const st = useStyles();
  const online = useOnline();
  const waiting = useSyncExternalStore(onChange, pending, pending);
  const refusals = useSyncExternalStore(onChange, refused, refused);
  const insets = useSafeAreaInsets();
  const [late, setLate] = useState(false);
  // Only mention syncing when it takes a moment, so a quick send doesn't flash.
  useEffect(() => {
    const t = setTimeout(() => setLate(waiting > 0), waiting > 0 ? 1500 : 0);
    return () => clearTimeout(t);
  }, [waiting]);
  if (refusals.length) {
    const last = refusals[refusals.length - 1];
    const more = refusals.length > 1 ? ` (and ${refusals.length - 1} more)` : "";
    return (
      <Pressable onPress={dismissRefused} accessibilityRole="alert" accessibilityHint="Tap to dismiss" testID="sync-refused"
        style={[st.bar, st.refused, { top: insets.top + 4 }]}>
        <Text style={[st.text, { color: colors.danger }]}>
          {`Not saved${more}: ${last.what} — ${last.why}`}
        </Text>
        <Text style={[st.dismiss, { color: colors.danger }]}>Tap to dismiss</Text>
      </Pressable>
    );
  }
  if (!(waiting && late)) return null;
  const changes = `${waiting} change${waiting === 1 ? "" : "s"}`;
  const text = online ? `Syncing ${changes}…` : `Offline · ${changes} waiting to sync`;
  return (
    <View pointerEvents="none" style={[st.bar, { top: insets.top + 4 }, online ? st.syncing : st.offline]}>
      <Text style={[st.text, online ? { color: colors.primary } : { color: colors.warnFg }]}>{text}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  bar: { position: "absolute", alignSelf: "center", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1, zIndex: 100 },
  offline: { backgroundColor: colors.warnBg, borderColor: colors.warnBd },
  syncing: { backgroundColor: colors.primarySoft, borderColor: colors.primaryBd },
  refused: { backgroundColor: colors.wrongBg, borderColor: colors.wrongBd, borderRadius: 14, maxWidth: "92%", alignItems: "center" },
  text: { fontSize: 12.5, fontWeight: "700" },
  dismiss: { fontSize: 11.5, fontWeight: "600", marginTop: 2 },
}));
