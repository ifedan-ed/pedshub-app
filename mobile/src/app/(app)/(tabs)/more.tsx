// More: search everything, your account and where you're signed in, and
// signing this phone out.
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/Icon";
import { Button, Card, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { flush, pending } from "@/lib/outbox";
import { useSession } from "@/lib/session";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";
import type { ExamList, Me } from "@/lib/types";

function Row({ icon, title, sub, onPress }: { icon: IconName; title: string; sub?: string; onPress: () => void }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <Pressable onPress={onPress} style={st.row}>
      <View style={st.ic}><Icon name={icon} color={colors.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={st.rowTitle}>{title}</Text>
        {sub ? <Text style={st.rowSub}>{sub}</Text> : null}
      </View>
      <Icon name="right" color={colors.subtle} />
    </Pressable>
  );
}

export default function More() {
  const colors = useColors();
  const st = useStyles();
  const { signOut, server } = useSession();
  // Signing out deletes what has not reached the server yet (it belongs to
  // the person leaving). What is waiting is sent first; whatever still cannot
  // go (no connection) is said, and only deleted if the person says so.
  const leave = async () => {
    await flush();
    const left = pending();
    if (!left) { await signOut(); return; }
    Alert.alert("Not everything is saved yet",
      `${left} change${left === 1 ? "" : "s"} on this phone ${left === 1 ? "hasn't" : "haven't"} reached PedsHub yet (no connection). Signing out now deletes ${left === 1 ? "it" : "them"}.`,
      [{ text: "Stay signed in", style: "cancel" }, { text: "Sign out anyway", style: "destructive", onPress: () => { signOut(); } }]);
  };
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me") });
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => api.get<ExamList>("/exams/") });
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...page, paddingBottom: 40 }}>
        <Text style={st.h1}>More</Text>
        <View style={{ paddingHorizontal: gutter }}>
          <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={st.avatar}><Text style={st.avatarText}>{(me.data?.name || "?").slice(0, 1).toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={st.name}>{me.data?.name || "…"}</Text>
              <Text style={st.email} numberOfLines={1}>{me.data?.email || server.replace(/^https?:\/\//, "")}</Text>
            </View>
          </Card>
        </View>
        {exams.data?.exams.length ? (
          <>
            <SectionTitle title="Studying for" />
            <View style={st.group}>
              <Row icon="target" title={exams.data.active_exam_name || "Choose an exam"} onPress={() => router.push("/exam")} />
            </View>
          </>
        ) : null}
        <SectionTitle title="Find" />
        <View style={st.group}>
          <Row icon="search" title="Search" sub="Articles, flashcards and pictures" onPress={() => router.push("/search")} />
          <Row icon="bookmark" title="Collections" sub="Articles and images you saved" onPress={() => router.push("/collections")} />
          <Row icon="sparkles" title="AI Mode" sub="Ask about anything in your library" onPress={() => router.push("/ai")} />
          <Row icon="sliders" title="Build a session" sub="Topics, how many, learning or exam" onPress={() => router.push("/new-session")} />
        </View>
        {me.data?.is_admin || me.data?.is_moderator ? (
          <>
            <SectionTitle title="Admin" />
            <View style={st.group}>
              {/* Editing questions, articles, pictures and access is web work: a big
                  screen and a keyboard. The app is the learner's view for everyone. */}
              <Row icon="external" title="Admin and editing" sub="Opens PedsHub on the web" onPress={() => Linking.openURL(server).catch(() => {})} />
            </View>
          </>
        ) : null}
        <SectionTitle title="Account" />
        <View style={st.group}>
          <Row icon="key" title="Sign-in & security" sub="Email, password, two-step, passkeys, where you’re signed in" onPress={() => router.push("/security")} />
          <Row icon="phone" title="Approve a sign-in" sub="Sign a computer in with this phone" onPress={() => router.push("/approve-signin")} />
        </View>
        <View style={{ padding: gutter }}>
          <Button kind="danger" icon="logout" label="Sign out of this phone" onPress={leave} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  h1: { color: colors.text, fontSize: 30, fontWeight: "800", paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 12, letterSpacing: -0.4 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.onFill, fontSize: 22, fontWeight: "800" },
  name: { color: colors.text, fontSize: 18, fontWeight: "800" },
  email: { color: colors.muted, fontSize: 14 },
  group: { marginHorizontal: gutter, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  ic: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  rowSub: { color: colors.muted, fontSize: 13.5 },
}));
