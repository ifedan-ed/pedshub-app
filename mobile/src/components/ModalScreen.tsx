// A screen shown as a full-screen modal (app/(app)/_layout.tsx: review, the
// card study) kept clear of the status bar and the home indicator.
//
// react-native-safe-area-context's SafeAreaView measured no top inset there on
// the iPhone (the 2026-11-28 walkthrough, iPhone 16 Pro simulator): the study
// header sat under the clock and the Dynamic Island, and its Undo button
// under the battery, out of reach. The insets the app's root
// SafeAreaProvider reports are the window's, and a full-screen modal covers
// the whole window, so they are the right ones; they are applied as padding.
import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function ModalScreen({ background, children }: { background: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: background, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
      {children}
    </View>
  );
}
