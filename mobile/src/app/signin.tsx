// Signing in, natively, with PedsHub's own sign-in (pedshub-go
// docs/signin.md): the website's steps, by the same API (lib/signin.ts). The
// email; then a password, with "Email me a code instead" under it; a second
// step when the server says one is due (authenticator app, recovery code,
// or an emailed code after a password); setting an authenticator app up
// there and then when one is required and missing. "Forgot password?" emails
// a link that opens the website. The answer is an access token and a
// refresh token for this phone, kept as before (lib/session). No browser
// sheet: nothing is shared with the phone's browser, so the next person on a
// shared phone starts from the email like anyone else.
//
// An account due to be deleted (pedshub-go docs/signin.md "Deleting your
// account") is asked "Keep it?" before anything is signed in: Keep my
// account (/auth/signin/keep) or Sign out. After asking for the deletion on
// this phone, this screen says the day once (lib/security DELETION_NOTICE).
//
// The server answers every address the same way, so this screen never says
// whether an account exists either.
//
// "New to PedsHub? Create an account" (when the administrator lets anyone
// join) opens the app's own join screen (app/join.tsx) with the email typed
// here; its look is this screen's (components/SignInParts).
//
// PedsHub's own sign-in is the only one: the old PedsHub SSO button and its
// browser sheet are gone with the server routes they used (/auth/sso/*,
// which answer 404). A server that does not offer it (/auth/signin/config
// 404 or enabled false) cannot sign anybody in, so the screen says PedsHub
// could not be reached and offers Try again, as for no connection.
import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";

import { AuthenticatorSetup, Card, Field, LinkText, Message, SignedOutPage, useSignInStyles, Who } from "@/components/SignInParts";
import { Button } from "@/components/ui";
import { SERVER } from "@/lib/server";
import { DROPPED_AT_SIGN_OUT, useSession } from "@/lib/session";
import { passkeysSupported, askPasskey } from "@/lib/passkey";
import { keepKnownDevice, withKnownDevice } from "@/lib/knownDevice";
import { deviceLabel, ownSignIn, post, screenFor, SignInError, type Answer } from "@/lib/signin";
import * as storage from "@/lib/storage";
import { deletionDate, deletionNotice, DELETION_NOTICE } from "@/lib/security";
import { makeStyles, useColors } from "@/lib/theme";

type Step = "email" | "password" | "code" | "second" | "setup" | "keep" | "forgot" | "forgotSent";

/** The sign-in options the server last gave (who may join, the ways in). */
const SIGNIN_OPTIONS = "ph:signin-options";

const SECOND: Record<string, string> = { totp: "Authenticator app", email_code: "Emailed code", recovery_code: "Recovery code" };

export default function SignIn() {
  const colors = useColors();
  const page = useSignInStyles();
  const own = useStyles();
  // The shared look with this screen's own few, joined once per scheme.
  const st = useMemo(() => ({ ...page, ...own }), [page, own]);
  const { setSignedIn } = useSession();
  const [step, setStep] = useState<Step>("email");
  // The address typed on the join screen comes back with its Sign in.
  const given = useLocalSearchParams<{ email?: string }>().email;
  const [email, setEmail] = useState(typeof given === "string" ? given : "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [flow, setFlow] = useState("");
  const [methods, setMethods] = useState<string[]>([]);
  const [method, setMethod] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [setup, setSetup] = useState<{ uri: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ reason: string; message: string } | null>(null);
  const [notice, setNotice] = useState("");
  // Changes a sign-in that ended took with it: said once, then forgotten.
  const [lost, setLost] = useState(0);
  // The day the account will be deleted: after asking for it here (said
  // once), or when a sign-in found it due (the keep step).
  const [deleting, setDeleting] = useState("");
  const [due, setDue] = useState("");
  // The form shows at once ("own"): it used to wait for the server's sign-in
  // options ("One moment…"), which on a slow network was a near-empty
  // screen for 10 s and more on the first start after installing. The
  // options last given are kept on the phone (SIGNIN_OPTIONS: site settings,
  // nothing personal) and used until the server answers; with none kept yet,
  // the email step needs none of them. "loading" is Try again's only.
  const [mode, setMode] = useState<"loading" | "own" | "unreachable">("own");
  const [joinOpen, setJoinOpen] = useState(false);
  // The ways in the administrator offers (Settings > Site policy).
  const [offered, setOffered] = useState<string[]>([]);
  const on = (m: string) => offered.includes(m);
  // Whether options were found kept on the phone: then a server that cannot
  // be reached right now leaves the form up (Continue says what is wrong),
  // rather than swapping it for "could not be reached".
  const hadKept = useRef(false);
  const apply = (on: Awaited<ReturnType<typeof ownSignIn>>) => {
    setMode(on ? "own" : "unreachable"); setJoinOpen(!!on && on.join === "open"); setOffered(on ? on.methods : []);
  };
  const probe = () => {
    ownSignIn(SERVER).then((on) => {
      apply(on);
      if (on) AsyncStorage.setItem(SIGNIN_OPTIONS, JSON.stringify(on)).catch(() => {});
    }).catch(() => { if (!hadKept.current) setMode("unreachable"); else setMode("own"); });
  };
  const ask = () => { setMode("loading"); probe(); };
  useEffect(() => {
    AsyncStorage.getItem(SIGNIN_OPTIONS).then((text) => {
      if (!text) return;
      hadKept.current = true;
      const kept = JSON.parse(text);
      setOffered(Array.isArray(kept.methods) ? kept.methods : []);
      setJoinOpen(kept.join === "open");
    }).catch(() => {}).finally(probe);
    // Once, on opening: the server is asked only after the kept options are
    // read, so its answer always lands last.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Making an account: the join screen, with the address typed here.
  const join = () => router.push({ pathname: "/join", params: email.trim() ? { email: email.trim() } : {} });

  useEffect(() => {
    AsyncStorage.getItem(DELETION_NOTICE).then((d) => {
      if (d) { setDeleting(d); AsyncStorage.removeItem(DELETION_NOTICE).catch(() => {}); }
    }).catch(() => {});
    AsyncStorage.getItem(DROPPED_AT_SIGN_OUT).then((n) => {
      if (n) { setLost(Number(n) || 0); AsyncStorage.removeItem(DROPPED_AT_SIGN_OUT).catch(() => {}); }
    }).catch(() => {});
  }, []);

  const go = (s: Step) => { setError(null); setNotice(""); setCode(""); setStep(s); };
  // Back from the join screen with an address ("You already have a PedsHub
  // account", or "Sign in" there): the email step, with it.
  const [came, setCame] = useState(given);
  if (given !== came) {
    setCame(given);
    if (typeof given === "string" && given) { setEmail(given); go("email"); }
  }

  const onAnswer = async (a: Answer) => {
    if (a.flow) setFlow(a.flow);
    const next = screenFor(a);
    // Signed in: the phone keeps the server's known-device token first
    // (lib/knownDevice), so its next start counts as this phone's own.
    if (next.name === "done") { await keepKnownDevice(storage, a); await setSignedIn(next.tokens); return; }
    if (next.name === "second") { setMethods(next.methods); setMethod(next.methods[0]); setCodeSent(false); go("second"); return; }
    if (next.name === "setup") {
      go("setup");
      setSetup(await post<{ uri: string; secret: string }>(SERVER, "/auth/signin/totp/setup", { flow: a.flow || flow }));
      return;
    }
    if (next.name === "code") go("code");
    if (next.name === "keep") { setDue(next.due); go("keep"); }
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setNotice("");
    try {
      await fn();
    } catch (e: any) {
      const r = e instanceof SignInError ? { reason: e.reason, message: e.message } : { reason: "", message: e?.message || "Sign-in failed" };
      if (r.reason === "flow_expired") setStep("email");
      setError(r);
    }
    setBusy(false);
  };

  const start = () => run(async () => {
    // With the known-device token from this phone's last sign-in, so wrong
    // tries elsewhere never lock this phone out (lib/knownDevice).
    const a = await post<Answer>(SERVER, "/auth/signin/start", await withKnownDevice(storage, { email, app: true, device: deviceLabel(Platform.OS) }));
    setFlow(a.flow || "");
    setPassword("");
    // The first way in offered: a password, else a code, else a passkey.
    if (on("password")) { go("password"); return; }
    if (on("email_code")) {
      await onAnswer(await post<Answer>(SERVER, "/auth/signin/code/send", { flow: a.flow }));
      setNotice(`We've sent a code to ${email}. It works for ten minutes.`);
      return;
    }
    await passkeyFor(a.flow || "");
  });
  const withPassword = () => run(async () => onAnswer(await post<Answer>(SERVER, "/auth/signin/password", { flow, password })));
  const sendCode = () => run(async () => {
    const a = await post<Answer>(SERVER, "/auth/signin/code/send", { flow });
    if (step === "second") { setCodeSent(true); setNotice(`We've emailed a code to ${email}. It works for ten minutes.`); return; }
    await onAnswer(a);
    setNotice(`We've sent a code to ${email}. It works for ten minutes.`);
  });
  const checkCode = () => run(async () => onAnswer(await post<Answer>(SERVER, "/auth/signin/code/check", { flow, code: code.trim() })));
  const second = () => run(async () => {
    const path = method === "totp" ? "/auth/signin/totp" : method === "recovery_code" ? "/auth/signin/recovery" : "/auth/signin/code/check";
    await onAnswer(await post<Answer>(SERVER, path, { flow, code: code.trim() }));
  });
  const confirmSetup = () => run(async () => onAnswer(await post<Answer>(SERVER, "/auth/signin/totp", { flow, code: code.trim() })));
  // A passkey: both steps at once (react-native-passkey; with the store build).
  async function passkeyFor(flow: string) {
    const options = await post<any>(SERVER, "/auth/signin/passkey/begin", { flow });
    let credential: unknown;
    try {
      credential = await askPasskey(options);
    } catch {
      throw new SignInError(0, "passkey_cancelled", "The passkey was not used. Try again, or sign in another way.");
    }
    await onAnswer(await post<Answer>(SERVER, "/auth/signin/passkey/finish", { flow, credential }));
  }
  const withPasskey = () => run(() => passkeyFor(flow));
  const keep = () => run(async () => onAnswer(await post<Answer>(SERVER, "/auth/signin/keep", { flow })));
  const notKept = () => { setFlow(""); setPassword(""); setDeleting(due); go("email"); };
  const forgot = () => run(async () => {
    await post(SERVER, "/auth/signin/reset/send", { email });
    go("forgotSent");
  });

  const field = (props: ComponentProps<typeof Field>) => <Field {...props} />;

  return (
    <SignedOutPage>
      {lost ? (
        <Text style={st.lost} accessibilityRole="alert">
          {`Your sign-in ended before ${lost} change${lost === 1 ? "" : "s"} made on this phone could reach PedsHub, so ${lost === 1 ? "it was" : "they were"} not saved. Sign in to carry on.`}
        </Text>
      ) : null}
      {deleting ? <Text style={st.lost} accessibilityRole="alert" testID="signin-deletion-notice">{deletionNotice(deleting)}</Text> : null}

      {mode === "loading" && <Text style={[st.lost, { color: colors.muted }]}>One moment…</Text>}
      {mode === "unreachable" && (
        <>
          <Text style={st.lost} accessibilityRole="alert">PedsHub could not be reached. Check your connection.</Text>
          <Button kind="primary" label="Try again" onPress={ask} style={{ alignSelf: "stretch", marginTop: 26 }} />
        </>
      )}
      {mode === "own" && <Card>
        {error ? <Message kind="error" text={error.message} /> : null}
        {error?.reason === "no_account" && joinOpen ? (
          <LinkText label="Create an account" onPress={join} testID="signin-join-account" />
        ) : null}
        {notice ? <Message kind="notice" text={notice} /> : null}

        {step === "email" && (
          <>
            <Text style={st.label}>Email</Text>
            {field({ value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none",
              autoComplete: "email", textContentType: "username", onSubmitEditing: start, returnKeyType: "next",
              testID: "signin-email", accessibilityLabel: "Email" })}
            <Button kind="primary" label="Continue" busy={busy} disabled={!email.trim()} onPress={start} style={st.full} />
            {/* Making an account: here in the app (app/join.tsx), when
                the administrator lets anyone join. */}
            {joinOpen ? <LinkText label="New to PedsHub? Create an account" onPress={join} testID="signin-join" /> : null}
          </>
        )}

        {step === "password" && (
          <>
            <Who email={email} onChange={() => go("email")} />
            <Text style={st.label}>Password</Text>
            {field({ value: password, onChangeText: setPassword, secureTextEntry: true, autoCapitalize: "none",
              autoComplete: "password", textContentType: "password", onSubmitEditing: withPassword, returnKeyType: "go",
              autoFocus: true, testID: "signin-password", accessibilityLabel: "Password" })}
            <Button kind="primary" label="Sign in" icon="key" busy={busy} disabled={!password} onPress={withPassword} style={st.full} />
            {on("email_code") ? <LinkText label="Email me a code instead" onPress={sendCode} disabled={busy} /> : null}
            {on("passkey") && passkeysSupported() ? <LinkText label="Use a passkey instead" onPress={withPasskey} disabled={busy} /> : null}
            <LinkText label="Forgot password?" onPress={() => go("forgot")} disabled={busy} />
          </>
        )}

        {step === "code" && (
          <>
            <Who email={email} onChange={() => go("email")} />
            <Text style={st.label}>Code from the email</Text>
            {field({ value: code, onChangeText: setCode, keyboardType: "number-pad", textContentType: "oneTimeCode",
              autoComplete: "one-time-code", maxLength: 12, autoFocus: true, onSubmitEditing: checkCode,
              style: st.code, testID: "signin-code", accessibilityLabel: "Code from the email" })}
            <Button kind="primary" label="Sign in" busy={busy} disabled={!code.trim()} onPress={checkCode} style={st.full} />
            <LinkText label="Send a new code" onPress={sendCode} disabled={busy} />
            {on("password") ? <LinkText label="Use your password instead" onPress={() => go("password")} disabled={busy} /> : null}
          </>
        )}

        {step === "second" && (
          <>
            <Text style={st.lead}>{"One more step: confirm it's you."}</Text>
            {methods.length > 1 && (
              <View style={st.choices}>
                {methods.map((m) => (
                  <Pressable key={m} onPress={() => { setMethod(m); setCode(""); setError(null); setNotice(""); }}
                    style={[st.choice, m === method && st.choiceOn]} accessibilityRole="tab" accessibilityState={{ selected: m === method }}>
                    <Text style={[st.choiceText, m === method && { color: colors.primary }]}>{SECOND[m]}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {method === "email_code" && !codeSent ? (
              <Button kind="primary" label="Email me a code" busy={busy} onPress={sendCode} style={st.full} />
            ) : (
              <>
                <Text style={st.label}>{method === "totp" ? "Code from your authenticator app" : method === "recovery_code" ? "One of your recovery codes" : "Code from the email"}</Text>
                {field({ value: code, onChangeText: setCode, keyboardType: method === "recovery_code" ? "default" : "number-pad",
                  autoCapitalize: "none", textContentType: "oneTimeCode", maxLength: 20, autoFocus: true, onSubmitEditing: second,
                  style: st.code, testID: "signin-second", accessibilityLabel: "Second step code" })}
                <Button kind="primary" label="Confirm" busy={busy} disabled={!code.trim()} onPress={second} style={st.full} />
              </>
            )}
          </>
        )}

        {step === "setup" && (
          <AuthenticatorSetup intro="Your account needs two-step verification. Add PedsHub to an authenticator app on this phone, then type the code it shows."
            setup={setup} code={code} onCode={setCode} busy={busy} onConfirm={confirmSetup} />
        )}

        {step === "keep" && (
          <>
            <Text style={st.lead} testID="signin-keep">{`Your account is due to be deleted on ${deletionDate(due)}. Keep it?`}</Text>
            <Button kind="primary" label="Keep my account" busy={busy} onPress={keep} style={st.full} testID="signin-keep-yes" />
            <Button label="Sign out" disabled={busy} onPress={notKept} style={st.full} testID="signin-keep-no" />
          </>
        )}

        {step === "forgot" && (
          <>
            <Text style={st.lead}>{"We'll email you a link to choose a new password. It opens the PedsHub website; then sign in here with the new password."}</Text>
            <Text style={st.label}>Email</Text>
            {field({ value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", accessibilityLabel: "Email" })}
            <Button kind="primary" label="Email me a link" busy={busy} disabled={!email.trim()} onPress={forgot} style={st.full} />
            <LinkText label="Back to sign in" onPress={() => go("password")} />
          </>
        )}
        {step === "forgotSent" && (
          <>
            <Text style={st.lead}>{`If ${email} has a PedsHub account, a link to choose a new password is on its way.`}</Text>
            <Button kind="primary" label="Back to sign in" onPress={() => go("password")} style={st.full} />
          </>
        )}
      </Card>}
    </SignedOutPage>
  );
}

// This screen's own few, beside the shared look (components/SignInParts).
const useStyles = makeStyles((colors) => StyleSheet.create({
  lost: { color: colors.warnFg, marginTop: 14, textAlign: "center", fontSize: 14.5, lineHeight: 20 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 },
  choice: { paddingHorizontal: 12, height: 36, borderRadius: 999, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
}));
