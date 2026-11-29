// The integrated tests' way in: pedshub://e2e-signin?access=<token> signs the
// test build in as the test account, with a short session minted for the run
// (scripts/e2e.sh). It works only in builds made with EXPO_PUBLIC_E2E=1
// (eas.json's e2e profile); in every other build the value is inlined as
// undefined, this page only goes home, and the sign-in code is dropped.
import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";

import { useSession } from "@/lib/session";

const E2E = process.env.EXPO_PUBLIC_E2E === "1";

export default function E2ESignIn() {
  const { access } = useLocalSearchParams<{ access?: string }>();
  const { setSignedIn } = useSession();
  useEffect(() => {
    if (E2E && access) setSignedIn({ access, refresh: "" }).then(() => router.replace("/"));
    else router.replace("/");
  }, [access, setSignedIn]);
  return null;
}
