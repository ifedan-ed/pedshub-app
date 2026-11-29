// Everything behind sign-in: the tabs, and the pages opened from them.
import { Stack } from "expo-router";

import { useColors } from "@/lib/theme";

export const unstable_settings = { anchor: "(tabs)" };

export default function AppLayout() {
  const colors = useColors();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="session/[quizId]" options={{ gestureEnabled: false }} />
      <Stack.Screen name="review" options={{ presentation: "fullScreenModal" }} />
    </Stack>
  );
}
