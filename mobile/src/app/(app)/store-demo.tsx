// App Store screenshots (test builds only): fills Home's and Study's data with
// samples, then opens the screen asked for — pedshub://store-demo?screen=home,
// question (a sample question in the player) or session (a sample finished
// session). Anywhere else it is just a way home.
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";

import { Loading } from "@/components/ui";
import { seedStoreDemo, STORE_DEMO } from "@/lib/storeDemo";

export default function StoreDemo() {
  const { screen } = useLocalSearchParams<{ screen?: string }>();
  const qc = useQueryClient();
  useEffect(() => {
    if (STORE_DEMO) seedStoreDemo(qc);
    if (STORE_DEMO && screen === "question") router.replace({ pathname: "/session/[quizId]", params: { quizId: "demo" } });
    else if (STORE_DEMO && screen === "session") router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: "demo" } });
    else router.replace("/");
  }, [qc, screen]);
  return <Loading />;
}
