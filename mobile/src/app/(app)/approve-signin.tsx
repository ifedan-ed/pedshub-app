// "Approve a sign-in": signing a computer in to this account from the phone
// (pedshub-go docs/signin.md, "QR sign-in"). The website shows a QR and an
// 8-character code under it; here the person scans the QR with the camera
// (expo-camera, a native module: with the store build that brings it) or
// types the code, sees what is asking (the browser and system, its address, whether
// it is this phone's own network) and the two words the website shows, and
// taps Approve or Deny. Approved, that browser is signed in to this account
// for 30 days at most; this phone stays as it is.
//
// The words are the check against a page that shows somebody else's QR: if
// they are not the words on the screen in front of you, deny.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { KeyboardRoom } from "@/components/KeyboardRoom";
import { QrScanner } from "@/components/QrScanner";
import { Button, Card } from "@/components/ui";
import { api } from "@/lib/api";
import { SERVER } from "@/lib/server";
import { qrCodeFrom } from "@/lib/signin";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

type Request = { words: string; browser: string; ip: string; same_network: boolean; created_at: string; expires_in: number };

export default function ApproveSignIn() {
  const colors = useColors();
  const st = useStyles();
  const [typed, setTyped] = useState("");
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [req, setReq] = useState<Request | null>(null);
  const [done, setDone] = useState<"approved" | "denied" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const look = async (raw: string) => {
    const c = qrCodeFrom(raw, SERVER);
    if (!c) { setError("That isn't a PedsHub sign-in code. It is the 8 letters and digits under the QR."); return; }
    setBusy(true); setError("");
    try {
      setReq(await api.post<Request>("/auth/signin/qr/inspect", { code: c }));
      setCode(c);
    } catch (e: any) {
      setError(e.message || "That sign-in request could not be read");
    }
    setBusy(false);
  };

  const answer = async (approve: boolean) => {
    if (!code) return;
    setBusy(true); setError("");
    try {
      await api.post("/auth/signin/qr/answer", { code, approve });
      setDone(approve ? "approved" : "denied");
    } catch (e: any) {
      setError(e.message || "That didn't go through");
    }
    setBusy(false);
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.h1}>Approve a sign-in</Text>
      </View>
      <KeyboardRoom>
        <ScrollView contentContainerStyle={{ ...page, padding: gutter, gap: 14 }} keyboardShouldPersistTaps="handled">
          {error ? <Text style={st.error} accessibilityRole="alert">{error}</Text> : null}

          {!req && !done && scanning && (
            <QrScanner onCode={(text) => { setScanning(false); look(text); }} onCancel={() => setScanning(false)} />
          )}

          {!req && !done && !scanning && (
            <Card>
              <Button kind="primary" icon="eye" label="Scan the QR code" onPress={() => { setError(""); setScanning(true); }} style={{ marginBottom: 14 }} />
              <Text style={st.lead}>On the computer, choose “Sign in with your phone”. Scan its QR code, or type the code shown under it.</Text>
              <TextInput value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} maxLength={12}
                placeholder="ABCD-2345" placeholderTextColor={colors.subtle} style={st.input} accessibilityLabel="Sign-in code"
                testID="approve-code" onSubmitEditing={() => look(typed)} />
              <Button kind="primary" label="Continue" busy={busy} disabled={!typed.trim()} onPress={() => look(typed)} />
            </Card>
          )}

          {req && !done && (
            <Card style={{ gap: 12 }}>
              <Text style={st.lead}>Does the computer show these words?</Text>
              <Text style={st.words} testID="approve-words">{req.words}</Text>
              <Row label="Browser" value={req.browser} />
              <Row label="Address" value={req.ip} />
              {req.same_network ? (
                <Text style={st.ok}>On the same network as this phone.</Text>
              ) : (
                <Text style={st.warn}>{"Not this phone's network. Approve only if you are at that computer yourself: a page that showed you somebody else's code would be asking you to let them in."}</Text>
              )}
              <Text style={st.sub}>Approving signs that browser in to your account.</Text>
              <Button kind="primary" icon="check" label="Approve" busy={busy} onPress={() => answer(true)} />
              <Button kind="danger" icon="x" label="Deny" disabled={busy} onPress={() => answer(false)} />
            </Card>
          )}

          {done && (
            <Card style={{ gap: 10, alignItems: "center" }}>
              <Icon name={done === "approved" ? "check" : "x"} size={36} color={done === "approved" ? colors.ok : colors.danger} />
              <Text style={st.lead}>{done === "approved" ? "Approved. The computer is signing in." : "Denied. Nothing was signed in."}</Text>
              <Button label="Done" onPress={() => router.back()} style={{ alignSelf: "stretch" }} />
            </Card>
          )}
        </ScrollView>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const st = useStyles();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
      <Text style={st.sub}>{label}</Text>
      <Text style={st.value}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h1: { color: colors.text, fontSize: 21, fontWeight: "800" },
  lead: { color: colors.text, fontSize: 15.5, lineHeight: 22, textAlign: "center" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, height: 52, fontSize: 20, letterSpacing: 3, textAlign: "center", color: colors.text, marginVertical: 12, backgroundColor: colors.field },
  words: { color: colors.primary, fontSize: 24, fontWeight: "800", textAlign: "center", paddingVertical: 8, backgroundColor: colors.primarySoft, borderRadius: 10 },
  sub: { color: colors.muted, fontSize: 14 },
  value: { color: colors.text, fontSize: 14, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  ok: { color: colors.correctFg, fontSize: 14 },
  warn: { color: colors.warnFg, backgroundColor: colors.warnBg, padding: 10, borderRadius: 10, fontSize: 14, lineHeight: 20 },
  error: { color: colors.wrongFg, backgroundColor: colors.wrongBg, borderColor: colors.wrongBd, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14.5 },
}));
