// Library pictures Dr Ike showed under an answer (src/lib/aiPictures.ts):
// each as its article shows it, its title and caption under it, and a link
// to the article and section it comes from.
//
// Tapping a picture opens it in the figure viewer, as tapping a picture in
// an article does (AuthImage: from /uploads with the sign-in token). It
// used to open its article, which on the website lost the answer being
// written (the owner, 2026-11-10); the article is the caption's "From …",
// opened as a cross-reference in an article is.
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { shownPictures } from "@/lib/aiPictures";
import { makeStyles } from "@/lib/theme";
import { AuthImage } from "./Figure";
import { tap } from "./ui";

export function AiPictures({ pictures }: { pictures: unknown }) {
  const st = useStyles();
  const list = shownPictures(pictures);
  if (!list.length) return null;
  return (
    <View style={st.list} testID="ai-pictures">
      {list.map((p) => {
        const open = () => {
          tap();
          router.push({ pathname: "/article/[ref]", params: { ref: String(p.articleId), ...(p.sectionId ? { section: p.sectionId } : {}) } });
        };
        return (
          <View key={p.key} style={st.picture}>
            <View style={st.frame}>
              <AuthImage path={p.path} alt={p.caption || p.title} />
            </View>
            {p.title ? <Text style={st.title}>{p.title}</Text> : null}
            {p.caption ? <Text style={st.caption}>{p.caption}</Text> : null}
            <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`From ${p.articleTitle}`} hitSlop={8}>
              <Text style={st.from}>From <Text style={st.link}>{p.articleTitle}</Text></Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  list: { gap: 14, marginTop: 12 },
  picture: { gap: 4 },
  frame: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  title: { color: colors.text, fontSize: 13.5, lineHeight: 19, fontWeight: "600", marginTop: 2 },
  caption: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  from: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  link: { color: colors.primary, fontWeight: "600" },
}));
