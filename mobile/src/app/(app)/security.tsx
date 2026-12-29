// More → Sign-in & security: the website's Settings panel in the app (lib/security.ts):
// the email (changed by a code sent to the new address), the password (set
// or changed, typed twice), two-step verification with an authenticator app
// and its recovery codes, passkeys (listed, renamed and removed; added here
// on an iPhone, iPad or Android phone, named for the device with nothing
// asked, as danitex adds them; on a phone that can't make one, added on
// pedshub.com in a browser), and where the
// account is signed in, each of which can be signed out.
//
// The authenticator app is set up by its key, shown as text, and an
// "Open in authenticator app" link (otpauth://); then the app's first code,
// then the recovery codes, shown once.
//
// A change that wants a recent sign-in, on a sign-in that isn't, asks to
// confirm it's you in place, then is made again: on an iPhone or iPad with
// a passkey on the account, the passkey first (Face ID or Touch ID); the
// password, or an emailed code.
//
// At the foot, Delete my account: what goes and what stays, said plainly;
// confirm it's you, type DELETE; the server deletes it in seven days
// (pedshub-go docs/signin.md "Deleting your account"). This phone signs out
// and the sign-in screen says the day.
import { createContext, useContext, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { KeyboardRoom } from "@/components/KeyboardRoom";
import { Button, Card, ErrorBox, Loading, SectionTitle, useToast } from "@/components/ui";
import { api, replaceAccessToken } from "@/lib/api";
import { askPasskey, makePasskey, passkeysSupported } from "@/lib/passkey";
import { keepRegistered } from "@/lib/push";
import {
  addsPasskeysHere, appPasskeyName, authenticatorLink, confirmsWithPasskeyHere, deleteConfirmed, DELETE_WORD, DELETION_NOTICE, deviceTimeZone, passwordProblem, passwordSaved, problemOf, sessionLine,
  WEB_SECURITY, type Overview, type PasswordChanged, type SessionRow,
} from "@/lib/security";
import { useSession } from "@/lib/session";
import { groupedKey } from "@/lib/signin";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

type Problem = { message: string; confirm: boolean } | null;

/** How many passkeys the account has, for "confirm it's you" in any block. */
const PasskeyCount = createContext(0);

/** Runs a change: busy while it goes, the server's refusal kept to say. A
 * refusal for want of a recent sign-in keeps the change, to make again once
 * the sign-in is confirmed (`retry`). */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [done, setDone] = useState("");
  const last = useRef<(() => Promise<unknown>) | null>(null);
  const act = async <T,>(fn: () => Promise<T>, said?: string, then?: (out: T) => unknown): Promise<T | undefined> => {
    setBusy(true); setProblem(null); setDone("");
    try {
      const out = await fn();
      if (said) setDone(said);
      last.current = null;
      if (then) await then(out);
      return out;
    } catch (e: any) {
      const p = problemOf(e);
      last.current = p.confirm ? () => act(fn, said, then) : null;
      setProblem(p);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  const retry = () => { const again = last.current; setProblem(null); if (again) again(); };
  return { busy, problem, done, act, retry, setProblem, setDone };
}

export default function Security() {
  const colors = useColors();
  const st = useStyles();
  const info = useQuery({ queryKey: ["signin-settings"], queryFn: () => api.get<Overview>("/auth/me/signin"), retry: false });
  const reload = () => { info.refetch(); };
  // A server without these settings (the Python backend alone) has no such
  // route: the settings are on the website there.
  const missing = (info.error as any)?.status === 404;
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={st.head}>
        <Pressable onPress={() => router.back()} style={st.iconBtn} accessibilityLabel="Back"><Icon name="left" /></Pressable>
        <Text style={st.h1} accessibilityRole="header">Sign-in & security</Text>
      </View>
      <KeyboardRoom>
        <PasskeyCount.Provider value={info.data?.passkeys?.length ?? 0}>
        <ScrollView contentContainerStyle={{ ...page, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          {info.isLoading ? <Loading /> : info.data ? (
            <>
              <EmailBlock info={info.data} reload={reload} />
              <PasswordBlock info={info.data} reload={reload} />
              <TwoStepBlock info={info.data} reload={reload} />
              <PasskeysBlock info={info.data} reload={reload} />
            </>
          ) : missing ? (
            <View style={{ padding: gutter }}>
              <Text style={st.note}>Your sign-in settings are on pedshub.com.</Text>
              <Button small icon="external" label="Open pedshub.com" style={[st.left, { marginTop: 8 }]} onPress={() => Linking.openURL(WEB_SECURITY).catch(() => {})} />
            </View>
          ) : (
            <ErrorBox message={(info.error as any)?.message || "Couldn't load your sign-in settings"} onRetry={reload} />
          )}
          <SessionsBlock />
          {info.data ? <DeleteBlock /> : null}
        </ScrollView>
        </PasskeyCount.Provider>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const st = useStyles();
  return (
    <>
      <SectionTitle title={title} />
      <View style={{ paddingHorizontal: gutter }}>
        <Card style={{ gap: 10 }}>
          {note ? <Text style={st.note}>{note}</Text> : null}
          {children}
        </Card>
      </View>
    </>
  );
}

/** A refusal; one wanting a recent sign-in asks to confirm it's you right
 * here, then makes the change again (`retry`). */
function Say({ problem, done, retry }: { problem?: Problem; done?: string; retry?: () => void }) {
  const st = useStyles();
  return (
    <>
      {problem?.confirm && retry ? <ConfirmStep onConfirmed={retry} /> : problem ? (
        <View style={st.error} accessibilityRole="alert"><Text style={st.errorText}>{problem.message}</Text></View>
      ) : null}
      {done ? <Text style={st.done} accessibilityRole="alert">{done}</Text> : null}
    </>
  );
}

/** Confirm it's you: a passkey the account has (first, on an iPhone or
 * iPad: the phone's own passkey sheet, /auth/me/confirm/passkey), the
 * password, or a code emailed to the account (/auth/me/confirm). The answer
 * is this sign-in's token with its sign-in time now, kept in place of the
 * old one. */
function ConfirmStep({ onConfirmed }: { onConfirmed: () => void }) {
  const st = useStyles();
  const canPasskey = confirmsWithPasskeyHere(Platform.OS, passkeysSupported(), useContext(PasskeyCount));
  const [by, setBy] = useState<"passkey" | "password" | "code">(canPasskey ? "passkey" : "password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e: any) { setError(e?.message || "Something went wrong. Try again."); }
    setBusy(false);
  };
  const done = (token: string) => { replaceAccessToken(token); onConfirmed(); };
  const send = () => run(async () => { await api.post("/auth/me/confirm/send"); setSent(true); setBy("code"); setCode(""); });
  const confirm = () => run(async () => {
    const r = await api.post<{ access_token: string }>("/auth/me/confirm", by === "password" ? { password } : { code: code.trim() });
    done(r.access_token);
  });
  // The phone's passkey sheet for the server's challenge (two minutes, one
  // use); an account found to have none goes to the password.
  const withPasskey = () => run(async () => {
    let begin: { id: string; options: unknown };
    try {
      begin = await api.post<{ id: string; options: unknown }>("/auth/me/confirm/passkey");
    } catch (e: any) {
      if (e?.reason === "no_passkey") setBy("password");
      throw e;
    }
    let credential: unknown;
    try {
      credential = await askPasskey(begin.options);
    } catch {
      setError("The passkey was not used. Try again, or use your password or an emailed code.");
      return;
    }
    const r = await api.post<{ access_token: string }>(`/auth/me/confirm/passkey/${encodeURIComponent(begin.id)}`, { credential });
    done(r.access_token);
  });
  const other = (to: "passkey" | "password") => () => { setBy(to); setError(""); };
  return (
    <View style={st.confirm} testID="confirm-step">
      <Text style={st.confirmTitle}>For your safety, confirm it’s you</Text>
      {error ? <Text style={st.errorText} accessibilityRole="alert">{error}</Text> : null}
      {by === "passkey" ? (
        <>
          <Text style={st.note}>Use your passkey: Face ID, Touch ID or this phone’s passcode.</Text>
          <View style={st.actions}>
            <Button small kind="primary" icon="key" label="Use your passkey" busy={busy} onPress={withPasskey} testID="confirm-passkey" />
            <Button small label="Use your password" disabled={busy} onPress={other("password")} />
            <Button small label="Email me a code instead" disabled={busy} onPress={send} />
          </View>
        </>
      ) : by === "password" ? (
        <>
          <Field label="Your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
            textContentType="password" onSubmitEditing={confirm} autoFocus />
          <View style={st.actions}>
            <Button small kind="primary" label="Confirm" busy={busy} disabled={!password} onPress={confirm} />
            {canPasskey ? <Button small label="Use your passkey" disabled={busy} onPress={other("passkey")} /> : null}
            <Button small label="Email me a code instead" disabled={busy} onPress={send} />
          </View>
        </>
      ) : (
        <>
          {sent ? <Text style={st.note}>We’ve emailed you a code. It works for ten minutes.</Text> : null}
          <Field label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode"
            autoComplete="one-time-code" maxLength={12} onSubmitEditing={confirm} style={st.code} />
          <View style={st.actions}>
            <Button small kind="primary" label="Confirm" busy={busy} disabled={!code.trim()} onPress={confirm} />
            {canPasskey ? <Button small label="Use your passkey" disabled={busy} onPress={other("passkey")} /> : null}
            <Button small label="Send a new code" disabled={busy} onPress={send} />
            <Button small label="Use your password" disabled={busy} onPress={other("password")} />
          </View>
        </>
      )}
    </View>
  );
}

function State({ on, label, testID }: { on: boolean; label: string; testID?: string }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <View style={st.stateRow}>
      <View style={[st.dot, { backgroundColor: on ? colors.ok : colors.subtle }]} />
      <Text style={st.state} testID={testID}>{label}</Text>
    </View>
  );
}

function Field({ label, ...props }: { label: string } & ComponentProps<typeof TextInput>) {
  const colors = useColors();
  const st = useStyles();
  return (
    <View>
      <Text style={st.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.subtle} autoCorrect={false} autoCapitalize="none" accessibilityLabel={label}
        {...props} style={[st.input, props.style]} />
    </View>
  );
}

function EmailBlock({ info, reload }: { info: Overview; reload: () => void }) {
  const st = useStyles();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const { busy, problem, done, act, retry } = useAction();
  const send = () => act(() => api.post("/auth/me/email", { email: email.trim() }), undefined, () => setSent(true));
  const confirm = () => act(() => api.post<{ access_token: string }>("/auth/me/email/verify", { code: code.trim() }), "Your email is changed.", (r) => {
    // The access token names the account by its address: the server's new
    // one, for the same sign-in.
    replaceAccessToken(r.access_token);
    setEditing(false); setSent(false); setCode(""); setEmail("");
    reload();
  });
  return (
    <Block title="Email">
      <Text style={st.value} testID="sec-email" selectable>{info.email}</Text>
      <Say problem={problem} done={done} retry={retry} />
      {!editing ? (
        <Button small label="Change email" icon="mail" style={st.left} onPress={() => setEditing(true)} />
      ) : !sent ? (
        <>
          <Field label="New email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email"
            textContentType="emailAddress" onSubmitEditing={send} returnKeyType="send" />
          <View style={st.actions}>
            <Button small kind="primary" label="Send a code to it" busy={busy} disabled={!email.trim()} onPress={send} />
            <Button small label="Cancel" onPress={() => setEditing(false)} />
          </View>
        </>
      ) : (
        <>
          <Text style={st.note}>{`We've sent a code to ${email.trim()}. Until you type it, sign-in codes go to the new address.`}</Text>
          <Field label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode"
            autoComplete="one-time-code" maxLength={12} onSubmitEditing={confirm} style={st.code} />
          <Button small kind="primary" label="Confirm" busy={busy} disabled={!code.trim()} onPress={confirm} style={st.left} />
        </>
      )}
    </Block>
  );
}

function PasswordBlock({ info, reload }: { info: Overview; reload: () => void }) {
  const st = useStyles();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const { busy, problem, done, act, retry, setProblem, setDone } = useAction();
  const min = info.password_rules?.min_length;
  const save = async () => {
    const wrong = passwordProblem(password, again, min);
    if (wrong) { setDone(""); setProblem({ message: wrong, confirm: false }); return; }
    // Every other browser and phone is signed out and this sign-in's token
    // stopped with them: it carries on with the new one the answer brings
    // (pedshub-go docs/signin.md), and registers for notifications
    // again (the server forgot every device).
    await act(() => api.post<PasswordChanged>("/auth/me/password", { current, password }), undefined,
      (r) => {
        if (r?.access_token) {
          replaceAccessToken(r.access_token);
          keepRegistered().catch(() => {});
        }
        setDone(passwordSaved(r));
        setOpen(false); setCurrent(""); setPassword(""); setAgain(""); reload();
      });
  };
  return (
    <Block title="Password">
      <State on={info.password} label={info.password ? "Set" : "None: you sign in with emailed codes"} />
      <Say problem={problem} done={done} retry={retry} />
      {!open ? (
        <Button small label={info.password ? "Change password" : "Set a password"} icon="key" style={st.left} onPress={() => setOpen(true)} />
      ) : (
        <>
          {info.password ? (
            <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" textContentType="password" />
          ) : null}
          <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
          <Field label="Repeat password" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={save} />
          {min ? <Text style={st.note}>{`At least ${min} characters.`}</Text> : null}
          <View style={st.actions}>
            <Button small kind="primary" label="Save password" busy={busy} disabled={!password || !again || (info.password && !current)} onPress={save} />
            <Button small label="Cancel" onPress={() => { setOpen(false); setProblem(null); }} />
          </View>
        </>
      )}
    </Block>
  );
}

function TwoStepBlock({ info, reload }: { info: Overview; reload: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const toast = useToast();
  const [setup, setSetup] = useState<{ uri: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const { busy, problem, done, act, retry } = useAction();
  const newCodes = () => act(() => api.post<{ codes: string[] }>("/auth/me/recovery-codes"), undefined, (r) => { setCodes(r.codes); reload(); });
  const start = () => act(() => api.post<{ uri: string; secret: string }>("/auth/me/totp"), undefined, (r) => { setSetup(r); setCode(""); });
  const verify = () => act(() => api.post("/auth/me/totp/verify", { code: code.trim() }), undefined,
    async () => { setSetup(null); setCode(""); reload(); await newCodes(); });
  const remove = () => act(() => api.del("/auth/me/totp"), "The authenticator app is removed.", reload);
  const link = authenticatorLink(setup?.uri);
  return (
    <Block title="Two-step verification"
      note={`A code from an authenticator app on your phone after your password or emailed code.${info.two_step_required ? " Your account requires it." : ""}`}>
      <State on={info.totp} label={info.totp ? "Authenticator app: on" : "Authenticator app: off"} testID="sec-totp" />
      <Say problem={problem} done={done} retry={retry} />
      {!setup && !codes ? (
        <View style={st.actions}>
          {!info.totp ? <Button small kind="primary" label="Set up an authenticator app" busy={busy} onPress={start} /> : null}
          {info.totp ? <Button small label={info.recovery_codes ? "New recovery codes" : "Make recovery codes"} busy={busy} onPress={newCodes} /> : null}
          {info.totp && !info.two_step_required ? <Button small kind="danger" label="Remove" disabled={busy} onPress={remove} /> : null}
        </View>
      ) : null}
      {busy && info.totp && !setup ? <Text style={st.note}>Making them takes a few seconds…</Text> : null}
      {setup ? (
        <View style={{ gap: 10 }}>
          <Text style={st.note}>Add PedsHub to an authenticator app on this phone, then type the code it shows.</Text>
          {link ? (
            <Button label="Open in authenticator app" icon="external"
              onPress={() => Linking.openURL(link).catch(() => toast("No authenticator app opened it: type the key instead", { error: true }))} />
          ) : null}
          <Text style={st.label}>Or type this key into the app</Text>
          <Text selectable style={st.key} testID="totp-key">{groupedKey(setup.secret)}</Text>
          <Field label="The 6-digit code the app shows" value={code} onChangeText={setCode} keyboardType="number-pad"
            textContentType="oneTimeCode" maxLength={8} onSubmitEditing={verify} style={st.code} />
          <View style={st.actions}>
            <Button small kind="primary" label="Confirm" busy={busy} disabled={code.trim().length < 6} onPress={verify} />
            <Button small label="Cancel" onPress={() => setSetup(null)} />
          </View>
        </View>
      ) : null}
      {codes ? (
        <View style={{ gap: 10 }} accessibilityRole="alert">
          <Text style={st.note}><Text style={{ fontWeight: "800", color: colors.text }}>Your recovery codes.</Text> Each works once, in place of the app. Keep them somewhere safe: they are shown only now.</Text>
          <View style={st.codes} testID="recovery-codes">
            {codes.map((c) => <Text key={c} selectable style={st.recovery}>{c}</Text>)}
          </View>
          <Button small label="I have kept them" icon="check" style={st.left} onPress={() => setCodes(null)} />
        </View>
      ) : null}
    </Block>
  );
}

function PasskeysBlock({ info, reload }: { info: Overview; reload: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const { busy, problem, done, act, retry, setProblem } = useAction();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const here = addsPasskeysHere(Platform.OS, passkeysSupported());
  const remove = (id: string) => act(() => api.del(`/auth/me/passkeys/${encodeURIComponent(id)}`), "Passkey removed.", reload);
  // Made on the phone's passkey sheet once the server has started it (after
  // confirming it's you, when the sign-in isn't recent: the start is what is
  // made again), then named for the device.
  const make = async (begin: { id: string; options: unknown }) => {
    let credential: unknown;
    try {
      credential = await makePasskey(begin.options);
    } catch {
      setProblem({ message: "The passkey was not made. Try again.", confirm: false });
      return;
    }
    const name = appPasskeyName(Platform.OS, Boolean((Platform as { isPad?: boolean }).isPad));
    await act(() => api.post(`/auth/me/passkeys/${encodeURIComponent(begin.id)}`, { credential, name }),
      `Passkey added as “${name}”. You can rename it.`, reload);
  };
  const add = () => act(() => api.post<{ id: string; options: unknown }>("/auth/me/passkeys"), undefined, make);
  const rename = () => {
    if (!renaming) return;
    act(() => api.patch(`/auth/me/passkeys/${encodeURIComponent(renaming.id)}`, { name: renaming.name }), "Passkey renamed.",
      () => { setRenaming(null); reload(); });
  };
  return (
    <Block title="Passkeys" note="Sign in with your phone's or computer's face, fingerprint or PIN instead of a password.">
      <Say problem={problem} done={done} retry={retry} />
      <View testID="passkeys">
        {info.passkeys.length ? info.passkeys.map((p) => renaming?.id === p.id ? (
          <View key={p.id} style={[st.listRow, st.renameRow]}>
            <Field label="New name for the passkey" value={renaming.name} maxLength={60} autoFocus autoCapitalize="sentences"
              onChangeText={(name) => setRenaming({ id: p.id, name })} onSubmitEditing={rename} returnKeyType="done" />
            <View style={st.actions}>
              <Button small kind="primary" label="Save" busy={busy} disabled={!renaming.name.trim()} onPress={rename} />
              <Button small label="Cancel" disabled={busy} onPress={() => setRenaming(null)} />
            </View>
          </View>
        ) : (
          <View key={p.id} style={st.listRow}>
            <Icon name="key" color={colors.primary} />
            <Text style={st.rowTitle} numberOfLines={1}>{p.name || "Passkey"}</Text>
            <Button small label="Rename" disabled={busy} onPress={() => { setProblem(null); setRenaming({ id: p.id, name: p.name || "" }); }}
              accessibilityLabel={`Rename ${p.name || "passkey"}`} />
            <Button small label="Remove" disabled={busy} onPress={() => remove(p.id)} accessibilityLabel={`Remove ${p.name || "passkey"}`} />
          </View>
        )) : <Text style={st.value}>No passkeys yet.</Text>}
      </View>
      {here ? (
        <Button small kind="primary" label="Add a passkey" busy={busy} onPress={add} style={st.left} testID="passkey-add" />
      ) : (
        <Pressable onPress={() => Linking.openURL(WEB_SECURITY).catch(() => {})} accessibilityRole="link" style={st.hint}>
          <Icon name="info" size={18} color={colors.muted} />
          <Text style={[st.note, { flex: 1 }]}>Add a passkey on <Text style={{ color: colors.primary, fontWeight: "700" }}>pedshub.com</Text> in a browser.</Text>
        </Pressable>
      )}
    </Block>
  );
}

function SessionsBlock() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["app-sessions"], queryFn: () => api.get<SessionRow[]>("/auth/sessions") });
  const { busy, problem, act, retry } = useAction();
  const end = (r: SessionRow) => act(() => api.del(`/auth/sessions/${encodeURIComponent(r.family)}`), undefined,
    () => qc.invalidateQueries({ queryKey: ["app-sessions"] }));
  return (
    <Block title="Signed in on" note="Apps signed in to this account. A browser's sign-in ends by itself after 30 days.">
      <Say problem={problem} retry={retry} />
      {q.isLoading ? <Loading /> : !q.data?.length ? <Text style={st.value}>No apps.</Text> : q.data.map((r) => {
        const line = sessionLine(r);
        return (
          <View key={r.family} style={st.listRow}>
            <Icon name="phone" color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={st.rowTitle} numberOfLines={1}>{line.title}</Text>
              {line.sub ? <Text style={st.note}>{line.sub}</Text> : null}
            </View>
            {r.current ? null : <Button small kind="danger" label="Sign out" disabled={busy} onPress={() => end(r)} accessibilityLabel={`Sign out ${line.title}`} />}
          </View>
        );
      })}
    </Block>
  );
}

function DeleteBlock() {
  const st = useStyles();
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const { busy, problem, act, retry } = useAction();
  const confirmed = deleteConfirmed(word);
  const remove = () => act(() => api.post<{ status: string; due_at: string }>("/auth/me/delete", { confirm: DELETE_WORD, time_zone: deviceTimeZone() }),
    undefined, async (r) => {
      // Every sign-in has ended on the server: this phone forgets its own,
      // and the sign-in screen says the day.
      try { await AsyncStorage.setItem(DELETION_NOTICE, r.due_at); } catch { /* the email says it too */ }
      await signOut();
    });
  return (
    <Block title="Delete my account"
      note="Your account is deleted seven days after you ask, and you're signed out everywhere at once. Changed your mind? Sign in before then and keep it.">
      {!open ? (
        <Button small kind="danger" label="Delete my account" style={st.left} onPress={() => setOpen(true)} testID="sec-delete-open" />
      ) : (
        <View style={{ gap: 10 }} testID="sec-delete">
          <Text style={st.note}><Text style={st.strong}>What is deleted: </Text>your account, your progress, your answers, your flashcard reviews,
            your notes and saved items, your AI Mode conversations, and your sign-in methods (password, passkeys, authenticator app).</Text>
          <Text style={st.note}><Text style={st.strong}>What stays: </Text>questions, articles and decks you wrote for others as an editor
            stay in PedsHub, without your name on them.</Text>
          <Text style={st.note}><Text style={st.strong}>This cannot be undone</Text> once the seven days have passed.</Text>
          <Say problem={problem} retry={retry} />
          <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoComplete="off"
            onSubmitEditing={() => { if (confirmed) remove(); }} testID="sec-delete-word" />
          <View style={st.actions}>
            <Button small kind="danger" label="Delete my account" busy={busy} disabled={!confirmed} onPress={remove} testID="sec-delete-confirm" />
            <Button small label="Cancel" disabled={busy} onPress={() => { setOpen(false); setWord(""); }} />
          </View>
        </View>
      )}
    </Block>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  strong: { fontWeight: "800", color: colors.text },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  h1: { color: colors.text, fontSize: 21, fontWeight: "800" },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  value: { color: colors.text, fontSize: 16 },
  stateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  state: { color: colors.text, fontSize: 15.5, fontWeight: "600" },
  left: { alignSelf: "flex-start" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: { color: colors.muted, fontSize: 12.5, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, height: 48, fontSize: 16, color: colors.text, backgroundColor: colors.field },
  code: { letterSpacing: 4, textAlign: "center", fontSize: 18 },
  error: { backgroundColor: colors.wrongBg, borderColor: colors.wrongBd, borderWidth: 1, borderRadius: 10, padding: 10 },
  errorText: { color: colors.wrongFg, fontSize: 14.5, lineHeight: 20 },
  done: { color: colors.correctFg, backgroundColor: colors.correctBg, borderColor: colors.correctBd, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 14.5, overflow: "hidden" },
  key: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 17, color: colors.text, textAlign: "center", padding: 10, backgroundColor: colors.bg, borderRadius: 10, letterSpacing: 1 },
  codes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  recovery: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 15, color: colors.text, backgroundColor: colors.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, overflow: "hidden" },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowTitle: { flex: 1, color: colors.text, fontSize: 15.5, fontWeight: "700" },
  confirm: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primarySoft },
  confirmTitle: { color: colors.text, fontSize: 15.5, fontWeight: "800" },
  hint: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 },
  renameRow: { flexDirection: "column", alignItems: "stretch", gap: 8 },
}));
