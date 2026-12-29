// Where the daily practice notification opens: today's session, started on
// the server the first time (POST /me/daily-practice/start, in this phone's
// zone) and the same session on any later tap, here or on the website; then
// the session itself, in place of this screen.
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHead } from "@/components/ScreenHead";
import { Button, ErrorBox, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { deviceTimeZone } from "@/lib/security";
import { gutter, useColors } from "@/lib/theme";

/** Today's daily practice session, as the server starts it. */
type DailySession = { id: number; title: string; questions_count: number; new: boolean };

export default function DailyPracticeScreen() {
  const colors = useColors();
  const [error, setError] = useState("");
  const asked = useRef(false);
  const start = () => {
    setError("");
    api.post<DailySession>("/me/daily-practice/start", { time_zone: deviceTimeZone() })
      .then((s) => router.replace({ pathname: "/session/[quizId]", params: { quizId: String(s.id) } }))
      .catch((e: any) => setError(e?.message || "Could not start today’s practice."));
  };
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    start();
  }, []);
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="Daily practice" />
      {error ? (
        <View style={{ padding: gutter, gap: 12 }}>
          <ErrorBox message={error} onRetry={start} />
          <Button label="Back to Home" icon="home" onPress={() => router.replace("/")} />
        </View>
      ) : <Loading label="Preparing today’s practice…" />}
    </SafeAreaView>
  );
}
