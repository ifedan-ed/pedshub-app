// A PubMed paper among an AI Mode answer's sources, as the website shows it
// (frontend/src/components/AiPaperCite.jsx): its Vancouver reference with the
// PMID as the link to PubMed, in the phone's browser. A paper cannot be read
// inside the app the way an article is, so there is nothing to open here;
// a tap (or a long press) shows what the answer took from it instead: the
// passage of the abstract Dr Ike was given and the paper's short reference,
// the passage selectable (components/ReadingText).
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { tap } from "@/components/ui";
import { makeStyles } from "@/lib/theme";
import { ReadingText } from "./ReadingText";

export type Paper = { pmid: string; short: string; reference: string; excerpt: string; url: string };

const openPubMed = (url: string) => { tap(); Linking.openURL(url).catch(() => {}); };

export function PaperSource({ n, paper }: { n: number; paper: Paper }) {
  const st = useStyles();
  const [open, setOpen] = useState(false);
  const toggle = () => { tap(); setOpen((v) => !v); };
  return (
    <View>
      <View style={st.row}>
        <Text style={st.num}>{n}</Text>
        {/* The reference itself is what is pressed; the PMID inside it is
            its own press, to PubMed. */}
        <Text style={st.ref} onPress={toggle} onLongPress={toggle} accessibilityState={{ expanded: open }}>
          {paper.reference}{" "}
          <Text style={st.pmid} accessibilityRole="link"
            onPress={(e) => { e?.stopPropagation?.(); openPubMed(paper.url); }}>PMID: {paper.pmid} ↗</Text>
        </Text>
      </View>
      {open ? <PaperCard paper={paper} style={st.under} /> : null}
    </View>
  );
}

/** What an answer took from a paper: its short reference, the passage of
 * the abstract Dr Ike was given, and PubMed. Under the paper in the sources
 * list, and in the sheet a tap on its number in the answer opens (ai.tsx). */
export function PaperCard({ paper, style }: { paper: Paper; style?: StyleProp<ViewStyle> }) {
  const st = useStyles();
  return (
    <View style={[st.card, style]} testID="ai-paper-card">
      <Text style={st.short}>{paper.short}</Text>
      {paper.excerpt ? <ReadingText selectable style={st.excerpt}>{paper.excerpt}</ReadingText> : null}
      <Pressable onPress={() => openPubMed(paper.url)} style={st.open} accessibilityRole="link">
        <Text style={st.openText}>PubMed ↗</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 4 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, color: colors.primary, textAlign: "center", lineHeight: 22, fontSize: 12.5, fontWeight: "800", overflow: "hidden" },
  ref: { flex: 1, color: colors.text, fontSize: 14.5, lineHeight: 20 },
  pmid: { color: colors.primary, fontWeight: "600" },
  card: { padding: 12, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  under: { marginLeft: 32, marginTop: 2, marginBottom: 4 },
  short: { color: colors.text, fontWeight: "700", fontSize: 14 },
  excerpt: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  open: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  openText: { color: colors.primary, fontWeight: "700", fontSize: 13.5 },
}));
