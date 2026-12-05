// The text screen of the test builds only (EXPO_PUBLIC_E2E=1, eas.json's e2e
// profile; in every other build the value is inlined as undefined and this
// page only goes home): reading text drawn by the app's native text view
// (modules/rich-text), for the walkthrough that checks it on EAS's iPhone
// simulator and Android emulator (.maestro/rich-text.yaml). No sign-in and
// no network: an AI answer and an article's paragraphs written for it.
//
// - an AI answer through Markdown, with bold, a key point, a named
//   highlight and citation marks, and a citation mark on its own, which
//   says here when it is opened (the walkthrough taps it);
// - the learner's own question as a chat bubble (a block that takes its
//   words' width);
// - a box to paste into, so the walkthrough can read what Copy put on the
//   phone's clipboard;
// - an article's paragraphs, long enough to scroll.
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Redirect } from "expo-router";

import { Markdown } from "@/components/Markdown";
import { ReadingText } from "@/components/ReadingText";
import { CITE_SCHEME, CiteChip } from "@/components/AiCite";
import { makeStyles } from "@/lib/theme";

const E2E = process.env.EXPO_PUBLIC_E2E === "1";

const ANSWER = [
  "**Croup** is a viral laryngotracheobronchitis of children aged 6 months to 3 years, with a barking cough and inspiratory stridor " +
  `[1](${CITE_SCHEME}1). ==A single dose of dexamethasone 0.15 mg/kg by mouth== shortens the illness [2](${CITE_SCHEME}2).`,
  "",
  "=={red-flag} Stridor at rest, drooling or a toxic look== need nebulised adrenaline and review at once.",
].join("\n");

const ARTICLE = [
  "## Assessment",
  "",
  "The Westley score adds stridor, retractions, air entry, cyanosis and the level of consciousness. A score of 2 or less is mild, 3 to 5 moderate, " +
  "6 to 11 severe and 12 or more impending respiratory failure.",
  "",
  "Children with mild croup can go home after a single dose of oral dexamethasone, with advice on when to return. Humidified air has no proven benefit.",
  "",
  "## Admission",
  "",
  "Admit a child who needs more than one dose of nebulised adrenaline, who is under 6 months, or whose family lives far from care.",
].join("\n");

export default function E2ERichText() {
  const st = useSt();
  const [opened, setOpened] = useState("");
  const [pasted, setPasted] = useState("");
  if (!E2E) return <Redirect href="/" />;
  return (
    <ScrollView contentContainerStyle={st.page} testID="rt-screen">
      <Text style={st.title}>Rich text</Text>
      <View style={st.mine}>
        <ReadingText selectable fit style={st.mineText} testID="rt-question">How is croup treated?</ReadingText>
      </View>
      <View testID="rt-answer">
        <Markdown size={16} cite={(n) => setOpened(`Opened source ${n}`)}>{ANSWER}</Markdown>
      </View>
      {/* A citation mark alone, as wide as itself (in a box that does not
          stretch to the column), so a tap at its middle is a tap on it. */}
      <View style={st.start}>
        <ReadingText selectable fit testID="rt-cite"><CiteChip n={3} size={16} onPress={(n) => setOpened(`Opened source ${n}`)} /></ReadingText>
      </View>
      <Text style={st.note} testID="rt-opened">{opened || "No source opened"}</Text>
      <TextInput value={pasted} onChangeText={setPasted} placeholder="Paste here" multiline style={st.input} testID="rt-paste" />
      <View testID="rt-article"><Markdown size={17}>{ARTICLE}</Markdown></View>
    </ScrollView>
  );
}

const useSt = makeStyles((colors) => StyleSheet.create({
  page: { padding: 16, gap: 12, paddingTop: 60, backgroundColor: colors.bg },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  mine: { alignSelf: "flex-end", maxWidth: "88%", backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  mineText: { color: colors.onFill, fontSize: 15.5, lineHeight: 21 },
  note: { fontSize: 14, color: colors.muted },
  start: { alignSelf: "flex-start" },
  input: { minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10, fontSize: 16, color: colors.text },
}));
