// The pieces the signed-out screens share (app/signin.tsx, app/join.tsx): the
// page (a sky-blue wash, PedsHub's icon and name; a night-blue one in dark),
// the raised card, its fields, labels and links, the messages, and setting up an
// authenticator app. One look for both, kept here, so a change to one is a
// change to the other.
import type { ComponentProps, ReactNode } from "react";
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { KeyboardRoom } from "@/components/KeyboardRoom";
import { Button, useToast } from "@/components/ui";
import { groupedKey } from "@/lib/signin";
import { gutter, makeStyles, useColors } from "@/lib/theme";

/** The page: the backdrop, room for the keyboard, PedsHub's icon, name and
 * line, then what the screen puts under them (its card). */
export function SignedOutPage({ children }: { children: ReactNode }) {
  const colors = useColors();
  const st = useSignInStyles();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.sky }}>
      <Backdrop />
      <KeyboardRoom>
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <Image source={require("../../assets/icon.png")} style={st.icon} />
          <Text style={st.h1}>PedsHub</Text>
          <Text style={st.tagline}>Paediatrics, learnt well: questions, articles and flashcards.</Text>
          {children}
        </ScrollView>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

/** The raised card the steps are in. */
export function Card({ children, title }: { children: ReactNode; title?: string }) {
  const st = useSignInStyles();
  return (
    <View style={st.panel}>
      {title ? <Text style={st.title} accessibilityRole="header">{title}</Text> : null}
      {children}
    </View>
  );
}

/** A labelled text field. The label is drawn above it and is what a screen
 * reader says (unless `accessibilityLabel` says more). */
export function Field({ label, ...props }: ComponentProps<typeof TextInput> & { label?: string }) {
  const colors = useColors();
  const st = useSignInStyles();
  return (
    <>
      {label ? <Text style={st.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.subtle} autoCorrect={false} accessibilityLabel={label}
        {...props} style={[st.input, props.style]} />
    </>
  );
}

/** A refusal (role alert) or a good word (role status), said by a screen
 * reader as it appears. */
export function Message({ kind, text, testID }: { kind: "error" | "notice"; text: string; testID?: string }) {
  const st = useSignInStyles();
  return (
    <Text style={kind === "error" ? st.error : st.notice} role={kind === "error" ? "alert" : "status"}
      accessibilityLiveRegion="polite" testID={testID}>{text}</Text>
  );
}

export function Who({ email, onChange }: { email: string; onChange: () => void }) {
  const st = useSignInStyles();
  return (
    <View style={st.who}>
      <Text style={st.whoText} numberOfLines={1}>{email}</Text>
      <Pressable onPress={onChange} accessibilityRole="button" hitSlop={8}><Text style={st.link}>Not you?</Text></Pressable>
    </View>
  );
}

export function LinkText({ label, onPress, disabled, testID }: { label: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  const st = useSignInStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" testID={testID} style={{ alignSelf: "center", paddingVertical: 10 }}>
      <Text style={[st.link, disabled && { opacity: 0.5 }]}>{label}</Text>
    </Pressable>
  );
}

/** Setting up an authenticator app when the server asks for one: the
 * button that hands the key to an app on this phone, the key to type, and
 * the code the app shows. `setup` is null while the server is asked. */
export function AuthenticatorSetup({ intro, setup, code, onCode, busy, onConfirm }: {
  intro: string; setup: { uri: string; secret: string } | null; code: string; onCode: (c: string) => void; busy: boolean; onConfirm: () => void;
}) {
  const st = useSignInStyles();
  const toast = useToast();
  return (
    <>
      <Text style={st.lead}>{intro}</Text>
      {setup ? (
        <>
          <Button label="Add to an authenticator app" icon="external" style={st.full}
            onPress={() => Linking.openURL(setup.uri).catch(() => toast("No authenticator app opened it: type the key instead", { error: true }))} />
          <Text style={[st.label, { marginTop: 14 }]}>Or type this key into the app</Text>
          <Text selectable style={st.key} testID="totp-key">{groupedKey(setup.secret)}</Text>
          <Field label="The 6-digit code the app shows" value={code} onChangeText={onCode} keyboardType="number-pad" maxLength={8}
            onSubmitEditing={onConfirm} style={st.code} testID="totp-code" accessibilityLabel="Authenticator code" />
          <Button kind="primary" label="Confirm" busy={busy} disabled={code.trim().length < 6} onPress={onConfirm} style={st.full} />
        </>
      ) : <Text style={st.lead}>One moment…</Text>}
    </>
  );
}

/** The soft background behind sign-in: a sky-blue wash fading to the card's
 * white (night blue to navy in dark) with two faint circles of the brand blue, so the screen is not flat. */
export function Backdrop() {
  const colors = useColors();
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 800">
      <Defs>
        <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.skyTop} />
          <Stop offset="0.55" stopColor={colors.skyMid} />
          <Stop offset="1" stopColor={colors.card} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="400" height="800" fill="url(#wash)" />
      {/* Faint brand circles: the same blue and teal in both themes. */}
      <Circle cx="360" cy="70" r="150" fill="#2563eb" opacity="0.07" />
      <Circle cx="20" cy="720" r="190" fill="#14b8a6" opacity="0.06" />
    </Svg>
  );
}

export const useSignInStyles = makeStyles((colors) => StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: gutter + 8, paddingVertical: 30 },
  // The app icon's own tile: white behind it in both themes, as on the home screen.
  icon: { width: 88, height: 88, borderRadius: 22, marginBottom: 16, backgroundColor: "#fff",
    // A blue glow under the tile and the card, PedsHub's own, kept in dark (where it barely shows).
    shadowColor: "#1e3a8a", shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  h1: { color: colors.ink, fontSize: 34, fontWeight: "800", letterSpacing: -0.6 },
  tagline: { color: colors.muted, fontSize: 15.5, lineHeight: 21, marginTop: 6, textAlign: "center", maxWidth: 300 },
  panel: { alignSelf: "stretch", marginTop: 26, backgroundColor: colors.card, borderRadius: 20, padding: 20,
    borderWidth: 1, borderColor: colors.skyCardBd,
    shadowColor: "#1e3a8a", shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  title: { color: colors.ink, fontSize: 21, fontWeight: "800", letterSpacing: -0.3, textAlign: "center", marginBottom: 14 },
  label: { color: colors.muted, fontSize: 12.5, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6, marginTop: 4 },
  input: { borderWidth: 1, borderColor: colors.skyFieldBd, borderRadius: 12, paddingHorizontal: 14, height: 52, fontSize: 16, color: colors.text, backgroundColor: colors.faint, marginBottom: 12 },
  code: { letterSpacing: 4, textAlign: "center", fontSize: 18 },
  full: { alignSelf: "stretch", marginTop: 2 },
  link: { color: colors.primary, fontSize: 15, fontWeight: "600" },
  lead: { color: colors.muted, fontSize: 15, lineHeight: 21, marginBottom: 12, textAlign: "center" },
  error: { color: colors.wrongFg, backgroundColor: colors.wrongBg, borderColor: colors.wrongBd, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12, fontSize: 14.5 },
  notice: { color: colors.correctFg, backgroundColor: colors.correctBg, borderColor: colors.correctBd, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12, fontSize: 14.5 },
  who: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, padding: 10, borderRadius: 10, backgroundColor: colors.bg, marginBottom: 12 },
  whoText: { flex: 1, color: colors.text, fontSize: 15 },
  key: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 17, color: colors.text, textAlign: "center", padding: 10, backgroundColor: colors.bg, borderRadius: 10, marginBottom: 12, letterSpacing: 1 },
}));
