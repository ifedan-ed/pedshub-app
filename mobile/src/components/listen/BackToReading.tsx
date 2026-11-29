// "Back to reading": shown above the Listen player while the text being
// read is out of sight because the reader scrolled away (the website's
// `.listen-back`). A tap brings it back and following starts again.
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { tap } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";

export function BackToReading({ label, bottom, onPress }: { label: string; bottom: number; onPress: () => void }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <View pointerEvents="box-none" style={[st.place, { bottom }]}>
      <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => [st.chip, pressed && { opacity: 0.85 }]} testID="listen-back">
        <Icon name="arrowDown" size={16} color={colors.text} />
        <Text style={st.text}>{label}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  place: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1, borderColor: colors.listenFigureEdge, backgroundColor: colors.card,
    shadowColor: colors.shadow, shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  text: { color: colors.text, fontSize: 15, fontWeight: "600" },
}));
