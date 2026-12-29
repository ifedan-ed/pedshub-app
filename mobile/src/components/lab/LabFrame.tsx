// What every lab screen shares, as the website's LabShell: the head, the
// lab's sections (Hearts, Operations, Models, Cases, ECG) with the one in
// view marked, and a placeholder while the data loads or one line when it
// could not. The screens decide only what to draw.
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router, usePathname, type Href } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHead } from "@/components/ScreenHead";
import { ErrorBox, Loading } from "@/components/ui";
import { SECTIONS, sectionOf } from "@/lib/lab/links";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import { LabChip } from "./LabParts";

export function LabFrame({ title, loading, failed, children, scroll = true }: {
  title: string;
  loading: boolean;
  failed: boolean;
  children?: ReactNode;
  /** False when the screen scrolls by itself (a list in a sheet, say). */
  scroll?: boolean;
}) {
  const colors = useColors();
  const st = useStyles();
  const current = sectionOf(usePathname());
  const body = failed ? <ErrorBox message="The lab could not load." /> : loading ? <Loading /> : children;
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title={title} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.sectionsBox}
        contentContainerStyle={st.sections} accessibilityRole="tablist" accessibilityLabel="Lab">
        {SECTIONS.map((s) => (
          // Replace, not push: moving between sections is not a trail to walk back.
          <LabChip key={s.href} label={s.label} on={s.href === current}
            onPress={() => { if (s.href !== current) router.replace(s.href as Href); }} />
        ))}
      </ScrollView>
      {scroll ? (
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">{body}</ScrollView>
      ) : <View style={{ flex: 1 }}>{body}</View>}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  // Its own height: a horizontal scroll view in a column is otherwise squeezed.
  sectionsBox: { flexGrow: 0, flexShrink: 0 },
  sections: { ...page, gap: 8, paddingHorizontal: gutter, paddingBottom: 8 },
  body: { ...page, padding: gutter, paddingTop: 4, gap: 12, paddingBottom: 48 },
}));
