// Creating a PedsHub account, in the app (pedshub-go docs/signin.md,
// "Creating an account"): the website's page (frontend/src/pages/JoinPage.jsx)
// step for step and word for word, by the same API (lib/join.ts). The email;
// the code the email holds ("Your PedsHub code"), which confirms the address;
// then the name and, if wanted, a password (Repeat password; the server's
// shortest length), or none, to sign in with emailed codes. Then signed in on
// this phone, as app/signin.tsx ends: the tokens kept by lib/session, and
// the signed-in screens follow.
//
// Opened from the sign-in screen ("New to PedsHub? Create an account"), with
// the email typed there. An address that already has an account is told so,
// with Sign in, which goes back to the sign-in screen with the address.
// How long the code works is the email's to say ("This code is valid for 10
// minutes."), as on the website: the server sets it, the screen doesn't
// repeat a number of its own.
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button } from "@/components/ui";
import { AuthenticatorSetup, Card, Field, LinkText, Message, SignedOutPage, useSignInStyles } from "@/components/SignInParts";
import { detailsProblem, joinBlocked, joinScreenFor, joinSettings, passwordHint, type JoinSettings } from "@/lib/join";
import { SERVER } from "@/lib/server";
import { useSession } from "@/lib/session";
import { makeStyles } from "@/lib/theme";
import { keepKnownDevice } from "@/lib/knownDevice";
import { deviceLabel, post, SignInError } from "@/lib/signin";
import * as storage from "@/lib/storage";

type Step = "email" | "code" | "details" | "setup";

export default function Join() {
  const st = useSignInStyles();
  const j = useStyles();
  const { setSignedIn } = useSession();
  const given = useLocalSearchParams<{ email?: string }>().email;
  const [settings, setSettings] = useState<JoinSettings | null>(null);
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(typeof given === "string" ? given : "");
  const [flow, setFlow] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [setup, setSetup] = useState<{ uri: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ reason: string; message: string } | null>(null);

  const ask = () => {
    joinSettings(SERVER).then((got) => { setError(null); setSettings(got); })
      .catch(() => setError({ reason: "offline", message: "PedsHub could not be reached. Check your connection." }));
  };
  useEffect(ask, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try {
      await fn();
    } catch (e: any) {
      const r = e instanceof SignInError ? { reason: e.reason, message: e.message } : { reason: "", message: e?.message || "Something went wrong. Try again." };
      // A sign-up left too long starts again from the address.
      if (r.reason === "flow_expired") { setStep("email"); setCode(""); }
      setError(r);
    }
    setBusy(false);
  };

  const onAnswer = async (a: any) => {
    if (a.flow) setFlow(a.flow);
    const next = joinScreenFor(a);
    // A finished sign-up is a sign-in: the phone keeps the known-device
    // token it brings (lib/knownDevice). The join sends none (the server's
    // /auth/signin/join takes none), so this is the phone's first.
    if (next.name === "done") { await keepKnownDevice(storage, a); await setSignedIn(next.tokens); return; }
    if (next.name === "setup") {
      setCode(""); setStep("setup");
      setSetup(await post<{ uri: string; secret: string }>(SERVER, "/auth/signin/totp/setup", { flow: a.flow || flow }));
      return;
    }
    setStep(next.name);
  };

  const start = () => run(async () => {
    setCode("");
    await onAnswer(await post(SERVER, "/auth/signin/join", { email: email.trim(), app: true, device: deviceLabel(Platform.OS) }));
  });
  const check = () => run(async () => onAnswer(await post(SERVER, "/auth/signin/code/check", { flow, code: code.trim() })));
  const finish = () => run(async () => {
    const wrong = detailsProblem(password, again, settings?.minLength ?? null);
    if (wrong) throw new SignInError(0, "details", wrong);
    await onAnswer(await post(SERVER, "/auth/signin/join/finish", { flow, name, password }));
  });
  const confirmSetup = () => run(async () => onAnswer(await post(SERVER, "/auth/signin/totp", { flow, code: code.trim() })));
  const toSignIn = () => router.dismissTo({ pathname: "/signin", params: email.trim() ? { email: email.trim() } : {} });

  const blocked = settings ? joinBlocked(settings) : null;
  const exists = error?.reason === "account_exists";

  return (
    <SignedOutPage>
      <Card title="Create your account">
        {error && !exists ? <Message kind="error" text={error.message} /> : null}
        {exists ? (
          <>
            <Message kind="notice" text="You already have a PedsHub account." testID="join-exists" />
            <Button kind="primary" label="Sign in" onPress={toSignIn} style={st.full} testID="join-signin" />
          </>
        ) : null}
        {!settings && error?.reason === "offline" ? <Button kind="primary" label="Try again" onPress={ask} style={st.full} /> : null}
        {!settings && !error ? <Text style={st.lead}>One moment…</Text> : null}
        {blocked && !error ? (settings?.join === "closed" && settings.enabled
          ? <Text style={st.lead}>{blocked}</Text>
          : <Message kind="error" text={blocked} />) : null}

        {settings && !blocked && step === "email" && !exists && (
          <>
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
              autoComplete="email" textContentType="username" onSubmitEditing={start} returnKeyType="next"
              autoFocus={!email} testID="join-email" />
            <Button kind="primary" label="Email me a code" busy={busy} disabled={!email.trim()} onPress={start} style={st.full} testID="join-start" />
            <Text style={[st.lead, { marginTop: 14, marginBottom: 0 }]}>
              {"We'll email you a code to confirm the address. No password needed unless you want one."}
            </Text>
          </>
        )}

        {step === "code" && (
          <>
            <Text style={st.lead}>{`We've sent a code to ${email.trim()}. Type it here.`}</Text>
            <Field label="Code from the email" value={code} onChangeText={setCode} autoCapitalize="characters"
              textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={12} autoFocus onSubmitEditing={check}
              returnKeyType="go" style={st.code} testID="join-code" />
            <Button kind="primary" label="Continue" busy={busy} disabled={!code.trim()} onPress={check} style={st.full} testID="join-check" />
          </>
        )}

        {step === "details" && (
          <>
            <Text style={st.lead}>Your email is confirmed. Last thing: your name.</Text>
            <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" autoCorrect={false}
              autoComplete="name" textContentType="name" maxLength={120} autoFocus returnKeyType="next" testID="join-name" />
            <Field label="Password (optional)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
              autoComplete="new-password" textContentType="newPassword" returnKeyType={password ? "next" : "go"}
              onSubmitEditing={password ? undefined : finish} testID="join-password" />
            {password ? (
              <Field label="Repeat password" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none"
                autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={finish} testID="join-repeat" />
            ) : null}
            <Text style={st.lead}>{passwordHint(settings?.minLength ?? null)}</Text>
            <Button kind="primary" label="Create my account" busy={busy} disabled={!name.trim()} onPress={finish} style={st.full} testID="join-finish" />
          </>
        )}

        {step === "setup" && (
          <AuthenticatorSetup intro="PedsHub asks everyone for two-step verification. Set up an authenticator app to finish."
            setup={setup} code={code} onCode={setCode} busy={busy} onConfirm={confirmSetup} />
        )}

        <View style={j.footer}>
          <Text style={j.footerText}>Already have an account?</Text>
          <LinkText label="Sign in" onPress={toSignIn} testID="join-to-signin" />
        </View>
      </Card>
    </SignedOutPage>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  footer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 },
  footerText: { color: colors.muted, fontSize: 15 },
}));
