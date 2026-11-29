// A pushed screen's top: Back, the title, and room for an action at the right.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { makeStyles } from "@/lib/theme";
import { Icon } from "./Icon";

export function ScreenHead({ title, right }: { title: string; right?: ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.head}>
      <Pressable onPress={() => router.back()} style={st.back} accessibilityRole="button" accessibilityLabel="Back"><Icon name="left" /></Pressable>
      <Text style={st.title} numberOfLines={1}>{title}</Text>
      {right}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, color: colors.text, fontSize: 22, fontWeight: "800" },
}));
