// The session player. Learning mode: answer, see at once whether it was
// right and why, or ask to see the answer. Exam mode: a clock, answers you
// can change, a question map, and End block at the end. Each answer is saved
// as it is given, and where you are is saved as you go, so leaving and
// coming back (here or on the web) lands in the same place.
//
// The clocks follow the website's (QuizPage.jsx): only in an exam, and only
// while the exam is on screen, not paused, and somebody is there — after 90
// seconds without a touch it asks "Still there?" and stops until answered.
// Time on each question is banked as you move between them and handed in
// with the answers, so leaving the phone never puts hours on an answer.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { AuthImage } from "@/components/Figure";
import { CopyText } from "@/components/CopyText";
import { Markdown } from "@/components/Markdown";
import { ReadingText } from "@/components/ReadingText";
import { Calculator, LabValues, QuestionFeedback } from "@/components/SessionTools";
import { Sheet, SheetAction, useAfterClose } from "@/components/Sheet";
import { Button, ErrorBox, Loading, tap, useToast } from "@/components/ui";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { api, ApiError } from "@/lib/api";
import { allAnswered } from "@/lib/endBlock";
import { isOnline, useOnline } from "@/lib/net";
import { askOnceAfterFinish } from "@/lib/push";
import { enqueue, flush, pending, send } from "@/lib/outbox";
import { demoSnapshot, STORE_DEMO } from "@/lib/storeDemo";
import { explanationWords, offersCopy } from "@/lib/reading";
import { gutter, makeStyles, shadow, useColors, page } from "@/lib/theme";
import type { Progress, QuizDetail } from "@/lib/types";

const SESSION_ID = `app-${Math.random().toString(36).slice(2, 10)}`;
const HDR = { "x-quiz-session": SESSION_ID };

function clock(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

type Local = { answers: Record<string, string>; revealed: number[]; idx: number; at: number };
const localKey = (attemptId: number) => `ph:play:${attemptId}`;
// Whether the share of answers per option is shown, remembered as the website remembers it.
const STATS_KEY = "ph:show-stats";
type Responses = { sample_size: number; options: { percentage: number }[] };

async function readLocal(attemptId: number): Promise<Local | null> {
  try { return JSON.parse((await AsyncStorage.getItem(localKey(attemptId))) || "null"); } catch { return null; }
}

type Snapshot = {
  quiz: QuizDetail; attemptId: number; mode: "study" | "exam"; answers: Record<string, string>; revealed: number[];
  idx: number; closed: boolean; timeLeft: number | null; totalTime: number | null; startedAt: string | null; favorites: number[];
  /** Questions whose attending tip was opened before answering, as the website counts hints. */
  hints: number[];
};

// The website's away check (hooks/useAwayDetector.js).
const AWAY_AFTER = 90_000; // 90 seconds without a touch or a scroll
const ANSWER_WITHIN = 60_000; // then a minute to say you're there

/** Whether this app is the one on screen: the website's "tab not hidden". */
function useOnScreen() {
  const [on, setOn] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setOn(s === "active"));
    return () => sub.remove();
  }, []);
  return on;
}

/** In an exam, after a stretch with no touch, ask whether anybody is there
 * (and, a minute later, take it they aren't). Either stops the clock.
 * `onAsk` hears the moment the question comes up. */
function useAwayCheck(enabled: boolean, onAsk: () => void) {
  const [asking, setAsking] = useState(false);
  const [away, setAway] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asked = useRef(onAsk);
  useEffect(() => { asked.current = onAsk; });
  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setAsking(true); asked.current(); }, AWAY_AFTER);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    arm();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [enabled, arm]);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAway(true), ANSWER_WITHIN);
    return () => clearTimeout(t);
  }, [asking]);
  // While the question stands, a stray touch doesn't answer it.
  const seen = () => { if (enabled && !asking) arm(); };
  const here = () => { setAsking(false); setAway(false); arm(); };
  return { asking: enabled && asking, away: enabled && away, seen, here };
}

/** Open a session: resume where it was left (here or on the web), or start a sitting. */
async function openSession(id: number, fresh = false): Promise<Snapshot> {
  // Whatever this phone did that hasn't reached the server yet goes first,
  // so the server's copy we read next already includes it.
  await flush();
  const [base, favs] = await Promise.all([
    api.get<QuizDetail>(`/quizzes/${id}`),
    api.get<{ question_id: number }[]>("/favorites").catch(() => []),
  ]);
  const favorites = (favs || []).map((f: any) => Number(f.question_id ?? f.id)).filter(Boolean);
  const fromSaved = async (saved: NonNullable<Progress>): Promise<Snapshot> => {
    const quiz = await api.get<QuizDetail>(`/quizzes/${id}?attempt_id=${saved.attempt_id}`);
    // Anything answered on this phone that the server doesn't show yet: only
    // while some of it is still waiting to go. Once all of it has gone, the
    // server's copy has it, and the phone's own could only undo answers
    // changed on the web since.
    const local = pending() ? await readLocal(saved.attempt_id) : null;
    const answers = { ...(saved.answers || {}), ...(local?.answers || {}) };
    const revealed = [...new Set([...(saved.revealed || []).map(Number), ...(local?.revealed || [])])];
    return {
      quiz, attemptId: saved.attempt_id, mode: quiz.attempt_mode === "study" ? "study" : "exam", answers,
      revealed, closed: !!saved.finished,
      idx: Math.min(Math.max(0, local?.idx ?? saved.current_idx ?? 0), Math.max(0, (quiz.questions || []).length - 1)),
      totalTime: saved.total_time || null,
      timeLeft: saved.total_time ? (saved.time_left != null ? Math.max(0, Number(saved.time_left)) : saved.total_time) : null,
      startedAt: saved.started_at || null, favorites, hints: (saved.hints || []).map(Number).filter(Number.isFinite),
    };
  };
  // "Sit again" (fresh) always begins a new sitting, as the website's ?restart=1.
  const saved = fresh ? null : await api.get<Progress>(`/attempts/progress?quiz_id=${id}`, HDR);
  if (saved) return fromSaved(saved);
  const wanted = base.mode === "timed" ? "exam" : "study";
  const started = await api.post<{ id: number; mode: string }>(`/attempts/start?quiz_id=${id}&mode=${wanted}${fresh ? "&fresh=true" : ""}`);
  const mode = started.mode === "exam" ? "exam" : started.mode === "study" ? "study" : wanted;
  const again = await api.get<Progress>(`/attempts/progress?quiz_id=${id}&attempt_id=${started.id}`, HDR);
  if (again) return fromSaved(again);
  const quiz = await api.get<QuizDetail>(`/quizzes/${id}?attempt_id=${started.id}${mode === "study" ? "&study=true" : ""}`);
  const startedAt = new Date().toISOString();
  const secs = mode === "exam" && quiz.time_limit_minutes ? quiz.time_limit_minutes * 60 : null;
  api.post("/attempts/progress", { quiz_id: id, attempt_id: started.id, answers: {}, current_idx: 0, mode, voice: null,
    time_left: secs, started_at: startedAt, total_time: secs }, HDR).catch(() => {});
  return { quiz, attemptId: started.id, mode, answers: {}, revealed: [], idx: 0, closed: false, timeLeft: secs, totalTime: secs, startedAt, favorites, hints: [] };
}

export default function SessionScreen() {
  const colors = useColors();
  const { quizId, fresh } = useLocalSearchParams<{ quizId: string; fresh?: string }>();
  const id = Number(quizId);
  // "Sit again" is read once, as the screen opens, and held for the visit (as
  // the website holds ?restart=1): read again without it, the session found
  // the new sitting still empty and went back to the finished one.
  const [anew] = useState(fresh === "1");
  const [openedAt] = useState(() => Date.now());
  // A sample question for App Store screenshots (test builds only).
  const demo = STORE_DEMO && quizId === "demo";
  // Opened once per visit: the app's refreshes leave a session being sat alone
  // (see _layout); answering here made it start again, resetting its clocks.
  const opened = useQuery({ queryKey: ["open-session", id, anew], queryFn: () => openSession(id, anew), staleTime: 0, retry: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false, meta: { sitting: true }, enabled: !demo });
  // The player starts from the copy read on this visit. The one kept from an
  // earlier visit (a week) can be behind what was answered since, here or on
  // the web: it put old answers and time back, and End block handed them in.
  // It opens only when the server can't be reached, and never as a new sitting.
  const unreachable = !isOnline() || opened.fetchStatus === "paused" || (opened.error instanceof ApiError && opened.error.status === 0);
  const d = opened.data && (opened.dataUpdatedAt >= openedAt || (unreachable && !anew)) ? opened.data : undefined;
  // Asked for once: left in the address, coming back here would begin yet
  // another sitting.
  useEffect(() => {
    if (fresh === "1" && d) router.setParams({ fresh: undefined });
  }, [fresh, d]);
  if (demo) return <Player id={0} start={demoSnapshot()} />;
  if (!d || !d.quiz.questions?.length) {
    const offline = !isOnline() || opened.fetchStatus === "paused";
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <Header title="Session" onClose={() => router.back()} />
        {d ? <ErrorBox message="This session has no questions." />
          : offline ? <ErrorBox message="You're offline" />
          : opened.error ? <ErrorBox message={(opened.error as Error).message || "Couldn't open this session"} onRetry={() => opened.refetch()} />
          : <Loading label="Opening your session…" />}
      </SafeAreaView>
    );
  }
  // Each copy read starts the player afresh from what the server says.
  return <Player key={`${d.attemptId}:${opened.dataUpdatedAt}`} id={id} start={d} />;
}

function Player({ id, start }: { id: number; start: Snapshot }) {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const toast = useToast();
  const [quiz] = useState(start.quiz);
  const attemptId = start.attemptId;
  const mode = start.mode;
  const [answers, setAnswers] = useState(start.answers);
  const [revealed, setRevealed] = useState(start.revealed);
  const [idx, setIdx] = useState(start.idx);
  const [closed, setClosed] = useState(start.closed);
  // A study session closing here (its last answer) is a finished session:
  // the first one on this phone asks for the daily practice notification,
  // once (lib/push; the system's prompt only, not waited for). Not one
  // opened already finished, to be read back.
  const openedClosed = useRef(start.closed);
  useEffect(() => {
    if (closed && !openedClosed.current) void askOnceAfterFinish();
  }, [closed]);
  const [timeLeft, setTimeLeft] = useState(start.timeLeft);
  const totalTime = start.totalTime;
  const startedAt = start.startedAt;
  const [favorites, setFavorites] = useState(start.favorites);
  const [hints, setHints] = useState(start.hints);
  const [mapOpen, setMapOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Options ruled out while working a question: working-out, not an answer,
  // so kept on this screen only, as on the website.
  const [ruledOut, setRuledOut] = useState<Record<number, number[]>>({});
  // The attending tip, open on the question it was opened for.
  const [tipFor, setTipFor] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  // The session's tools: one panel, its content switched, so a tool opens
  // from the list without one window replacing another.
  const [tool, setTool] = useState<null | "menu" | "labs" | "calc" | "feedback">(null);
  const [submitting, setSubmitting] = useState(false);
  const scroll = useRef<ScrollView>(null);

  const isStudy = mode === "study";
  const questions = useMemo(() => quiz.questions || [], [quiz]);
  const q = questions[idx];

  // --- the clocks ------------------------------------------------------------
  // Running only in an exam that is on screen, not paused, with somebody there.
  const onScreen = useOnScreen();
  // One popup at a time (iOS shows no other): the next opens once the last
  // has gone. "Still there?" closes whatever is open, and follows it.
  const after = useAfterClose();
  const [askShown, setAskShown] = useState(false);
  const away = useAwayCheck(!isStudy && !closed, () => {
    const open = tool != null || mapOpen || confirming;
    setTool(null); setMapOpen(false); setConfirming(false);
    if (open) after.then(() => setAskShown(true)); else setAskShown(true);
  });
  const imHere = () => { setAskShown(false); away.here(); };
  const running = !isStudy && !closed && onScreen && !paused && !away.asking && !away.away;
  // Seconds on each question, banked as you leave it; the one on screen is
  // counted in `visit` until then.
  const times = useRef<Record<number, number>>({});
  const visit = useRef({ id: 0, seconds: 0 });
  const qid = q?.id;
  useEffect(() => {
    if (!qid) return;
    const v = { id: qid, seconds: 0 };
    const bank = times.current;
    visit.current = v;
    scroll.current?.scrollTo({ y: 0, animated: false });
    return () => { if (v.seconds > 0) bank[v.id] = (bank[v.id] || 0) + v.seconds; };
  }, [qid]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      visit.current.seconds += 1;
      setTimeLeft((s) => (s == null ? s : Math.max(0, s - 1)));
    }, 1000);
    return () => clearInterval(t);
  }, [running]);

  // --- what everybody else picked ---------------------------------------------
  // In study, once the answer is out: the share of answers per option, as
  // percentages beside the options, as on the website.
  const answerOut = isStudy && !!q && (answers[q.id] != null || revealed.includes(q.id) || closed);
  const responses = useQuery({
    queryKey: ["responses", attemptId, qid],
    queryFn: () => api.get<Responses>(`/study-tools/attempts/${attemptId}/questions/${qid}/responses`),
    enabled: !!attemptId && !!qid && answerOut, staleTime: 60_000, retry: false,
  });
  const statsPref = useQuery({ queryKey: ["pref", STATS_KEY], queryFn: async () => (await AsyncStorage.getItem(STATS_KEY)) !== "0", staleTime: Infinity });
  const showStats = statsPref.data ?? true;
  const toggleStats = () => {
    tap();
    qc.setQueryData(["pref", STATS_KEY], !showStats);
    AsyncStorage.setItem(STATS_KEY, showStats ? "0" : "1").catch(() => {});
  };
  const stats = answerOut && showStats && responses.data?.sample_size ? responses.data.options : null;

  // --- saving where you are --------------------------------------------------
  // With your answers as they change, and the clock every 15 seconds while it
  // runs and whenever it stops — not on every tick, which kept a save always
  // in flight ("Syncing 1 change").
  const clockNow = useRef(timeLeft);
  useEffect(() => { clockNow.current = timeLeft; }, [timeLeft]);
  const save = useCallback(() => {
    if (!attemptId) return;
    const local: Local = { answers, revealed, idx, at: Date.now() };
    AsyncStorage.setItem(localKey(attemptId), JSON.stringify(local)).catch(() => {});
    send("POST", "/attempts/progress", { quiz_id: id, attempt_id: attemptId, answers, hints, revealed, current_idx: idx, mode,
      voice: null, time_left: clockNow.current, started_at: startedAt, total_time: totalTime }, { key: `progress:${attemptId}`, headers: HDR });
  }, [id, attemptId, answers, hints, revealed, idx, mode, startedAt, totalTime]);
  useEffect(() => {
    const t = setTimeout(save, 600);
    return () => clearTimeout(t);
  }, [save]);
  const timed = timeLeft != null;
  useEffect(() => {
    if (!running || !timed) return;
    const t = setInterval(save, 15_000);
    return () => clearInterval(t);
  }, [running, timed, save]);
  useEffect(() => { if (!running && !isStudy && !closed) save(); }, [running, isStudy, closed, save]);

  // --- the exam clock ----------------------------------------------------------
  // When the clock runs out the block is handed in by itself, and a hand-in
  // that fails waits before the next try, longer each time (up to a minute):
  // tried again at once, it hammered the server with an error and a buzz on
  // every pass for as long as the screen stayed open.
  //
  // Offline when it runs out, the hand-in waits on the phone, in the outbox
  // after the answers, and goes as soon as the connection is back — whether
  // this screen is still open or not, and after a restart of the app. The
  // screen says so while it waits. It used to say "end the block once you're
  // back online" and leave it to the learner: nothing handed it in.
  const autoNext = useRef(0);
  const autoWait = useRef(5_000);
  const online = useOnline();
  const [waitingHandIn, setWaitingHandIn] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const handIn = useCallback(async (auto = false) => {
    if (!attemptId || submitting) return;
    // The question still open hasn't been banked yet; without it the last
    // question would report no time at all.
    const open = visit.current;
    const timings = isStudy ? {} : { ...times.current, ...(open.id ? { [open.id]: (times.current[open.id] || 0) + open.seconds } : {}) };
    const body = { answers: Object.entries(answers).map(([qid, a]) => ({ question_id: Number(qid), user_answer: a })), timings, hints };
    const done = () => {
      api.del(`/attempts/progress/${attemptId}`).catch(() => {});
      // An exam handed in is a finished session: the daily practice
      // notification is asked for once (lib/push), never waited for.
      void askOnceAfterFinish();
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    };
    if (!isOnline()) {
      if (!auto) {
        toast("You're offline. Your answers are saved — end the block once you're back online.", { error: true });
        return;
      }
      // Time is up: handed in when the connection is back, by the outbox.
      const handedIn = (_data: unknown, refused?: ApiError) => {
        const already = !!refused && refused.status === 400 && /already submitted/i.test(refused.message);
        if (refused && !already) {
          // Refused for good (the session was removed, say): said, and the
          // screen's own hand-in tries again while it is open.
          if (mounted.current) { setWaitingHandIn(false); toast(refused.message, { error: true }); }
          return;
        }
        done();
        if (!mounted.current) return;
        setWaitingHandIn(false);
        if (already) {
          router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } });
        } else {
          toast("Time's up — handed in now you're back online");
          router.replace({ pathname: "/results/[attemptId]", params: { attemptId: String(attemptId), q: String(idx + 1) } });
        }
      };
      setWaitingHandIn(true);
      enqueue(`submit:${attemptId}`, "POST", `/attempts/${attemptId}/submit`, body, handedIn);
      return;
    }
    setSubmitting(true);
    try {
      await flush();
      await api.post(`/attempts/${attemptId}/submit`, body);
      done();
      // As on the website: a block the clock ended opens its review on the
      // question in front of you; one ended by hand opens the session's page.
      if (auto) {
        toast("Time's up");
        router.replace({ pathname: "/results/[attemptId]", params: { attemptId: String(attemptId), q: String(idx + 1) } });
      } else {
        router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } });
      }
    } catch (e: any) {
      // Already handed in (a reply lost on the way, or ended on the website):
      // the block is over, and its page says how it went.
      if (e instanceof ApiError && e.status === 400 && /already submitted/i.test(e.message)) {
        done();
        router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } });
        return;
      }
      autoNext.current = Date.now() + autoWait.current;
      autoWait.current = Math.min(autoWait.current * 2, 60_000);
      toast(e.message, { error: true });
      setSubmitting(false);
    }
  }, [attemptId, answers, hints, isStudy, submitting, qc, toast, idx]);

  useEffect(() => {
    if (timeLeft == null || timeLeft > 0 || closed || isStudy || submitting || waitingHandIn) return;
    const t = setTimeout(() => handIn(true), Math.max(0, autoNext.current - Date.now()));
    return () => clearTimeout(t);
  }, [timeLeft, closed, isStudy, submitting, waitingHandIn, handIn]);
  // Back online with the hand-in waiting: the outbox sends it (and the
  // answers before it) by itself; this only nudges it, for a connection the
  // phone saw come back before the outbox did.
  useEffect(() => { if (online && waitingHandIn) flush(); }, [online, waitingHandIn]);

  // --- answering -----------------------------------------------------------
  const choose = (value: string) => {
    if (!q || !attemptId || closed) return;
    if (isStudy && (answers[q.id] != null || revealed.includes(q.id))) return;
    tap();
    const next: Record<string, string> = { ...answers, [q.id]: value };
    setAnswers(next);
    // Study is untimed: no time is sent, so none is stored. In an exam, the
    // time of this visit if it's the first; later visits go in with the hand-in.
    const spent = isStudy ? undefined : (times.current[q.id] || 0) === 0 ? visit.current.seconds : undefined;
    send("POST", `/attempts/${attemptId}/answer`, {
      question_id: q.id, user_answer: value, used_hint: hints.includes(q.id), seconds_spent: spent,
    }).then(() => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    });
    // The server closes a study session on the answer that completes it;
    // the phone knows that too, so it works the same offline.
    if (isStudy && questions.every((x) => next[x.id] != null && next[x.id] !== "")) setClosed(true);
  };

  const showAnswer = () => {
    if (!q || !attemptId || revealed.includes(q.id)) return;
    setRevealed((r) => [...r, q.id]);
    if (answers[q.id] == null) send("POST", `/attempts/${attemptId}/answer`, { question_id: q.id, user_answer: "", used_hint: hints.includes(q.id) });
  };

  // The attending tip counts as a hint when opened before the answer is in;
  // opening it while reading the explanation is revision, not a hint.
  const toggleTip = () => {
    if (!q) return;
    tap();
    if (tipFor !== q.id && !answers[q.id]) setHints((h) => (h.includes(q.id) ? h : [...h, q.id]));
    setTipFor((t) => (t === q.id ? null : q.id));
  };
  const isRuledOut = (i: number) => (q ? (ruledOut[q.id] || []).includes(i) : false);
  const toggleRuledOut = (i: number) => {
    if (!q) return;
    tap();
    setRuledOut((prev) => {
      const out = new Set(prev[q.id] || []);
      if (out.has(i)) out.delete(i); else out.add(i);
      return { ...prev, [q.id]: [...out] };
    });
  };

  const resetQuestion = () => {
    if (!q || !attemptId || closed) return;
    setAnswers((prev) => { const next = { ...prev }; delete next[q.id]; return next; });
    setRevealed((r) => r.filter((x) => x !== q.id));
    send("DELETE", `/attempts/${attemptId}/answer/${q.id}`);
  };

  const toggleSave = async () => {
    if (!q) return;
    const on = favorites.includes(q.id);
    setFavorites((f) => (on ? f.filter((x) => x !== q.id) : [...f, q.id]));
    if (on) send("DELETE", `/favorites/${q.id}`);
    else send("POST", "/favorites", { question_id: q.id });
    toast(on ? "Removed from saved questions" : "Saved for later");
  };

  // Leaving for the session's page: score, what to do next, Review and Resume.
  const leave = () => {
    if (!attemptId) return router.back();
    if (!closed) save();
    tap();
    router.replace({ pathname: "/session-analysis/[attemptId]", params: { attemptId: String(attemptId) } });
  };

  const confirmHandIn = () => { tap(); setConfirming(true); };
  const unanswered = questions.filter((x) => answers[x.id] == null).length;

  const mine = answers[q.id];
  const shown = isStudy && (mine != null || revealed.includes(q.id) || closed);
  // Nothing left to narrow down once the question is marked.
  const marked = shown || closed;
  const answeredCount = questions.filter((x) => answers[x.id] != null && answers[x.id] !== "").length;
  const correctCount = questions.filter((x) => x.correct_answer && answers[x.id] === x.correct_answer).length;
  const last = idx === questions.length - 1;

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }} onTouchStart={away.seen}>
      <Header
        title={quiz.title}
        sub={`${idx + 1} of ${questions.length}${isStudy ? " · Learning" : " · Exam"}`}
        onClose={() => router.back()}
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {!isStudy && timeLeft != null ? (
              <View style={[st.clock, timeLeft < 60 && { backgroundColor: colors.wrongBg }]}>
                <Icon name="timer" size={16} color={timeLeft < 60 ? colors.danger : colors.text} />
                <Text style={[st.clockText, timeLeft < 60 && { color: colors.danger }]}>{clock(timeLeft)}</Text>
              </View>
            ) : null}
            <Pressable onPress={toggleSave} style={st.iconBtn} accessibilityLabel={favorites.includes(q.id) ? "Unsave question" : "Save question"}>
              <Icon name={favorites.includes(q.id) ? "bookmarkFill" : "bookmark"} color={favorites.includes(q.id) ? colors.primary : colors.text} size={22} />
            </Pressable>
            {!isStudy ? (
              <Pressable onPress={() => setMapOpen(true)} style={st.iconBtn} accessibilityLabel="Question map">
                <Icon name="grid" size={22} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => { tap(); setTool("menu"); }} style={st.iconBtn} accessibilityLabel="Tools">
              <Icon name="more" size={22} />
            </Pressable>
          </View>
        }
      />
      <View style={st.progress}><View style={[st.progressFill, { width: `${(100 * (idx + 1)) / questions.length}%` }]} /></View>
      {waitingHandIn ? (
        <View style={st.waiting} accessibilityRole="alert" testID="hand-in-waiting">
          <Text style={st.waitingTitle}>Time&apos;s up</Text>
          <Text style={st.waitingText}>
            {online
              ? "Handing in your block…"
              : "You're offline. Your answers are kept on this phone, and the block is handed in as soon as the connection is back — you don't need to do anything."}
          </Text>
        </View>
      ) : null}

      <ScrollView ref={scroll} contentContainerStyle={{ ...page, padding: gutter, paddingBottom: 30 }}>
        {q.category_breadcrumbs?.length ? (
          <Text style={st.crumbs} numberOfLines={1}>{q.category_breadcrumbs.map((b) => b.name).join(" › ")}</Text>
        ) : null}
        <Markdown attemptId={attemptId}>{q.question_text}</Markdown>
        {q.image_path ? <AuthImage path={q.image_path} attemptId={attemptId} /> : null}

        {q.attending_tip ? (
          <View style={{ marginBottom: 10 }}>
            <Pressable onPress={toggleTip} style={[st.tipBtn, tipFor === q.id && st.tipBtnOn]} accessibilityRole="button"
              accessibilityState={{ selected: tipFor === q.id }} accessibilityLabel="Attending tip">
              <Text style={[st.tipBtnText, tipFor === q.id && { color: colors.primary }]}>⚕ Attending tip</Text>
            </Pressable>
            {tipFor === q.id ? (
              <View style={st.tip}>
                <Text style={st.tipMark}>⚕</Text>
                <View style={{ flex: 1 }}><Markdown size={15.5} attemptId={attemptId}>{q.attending_tip}</Markdown></View>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: 10, marginTop: 6 }}>
          {q.options.map((opt, i) => {
            const picked = mine === opt;
            const right = shown && q.correct_answer === opt;
            const wrong = shown && picked && q.correct_answer !== opt;
            const letter = String.fromCharCode(65 + i);
            const out = !marked && isRuledOut(i);
            return (
              <View key={`${i}-${opt}`} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                <Pressable onPress={() => choose(opt)} disabled={closed || (isStudy && shown)} testID={`option-${letter}`}
                  style={[st.option, { flex: 1 }, picked && !shown && st.optionPicked, right && st.optionRight, wrong && st.optionWrong]}
                  accessibilityRole="button" accessibilityState={{ selected: picked }}>
                  <View style={[st.letter, out && { opacity: 0.4 }, picked && !shown && { backgroundColor: colors.primary, borderColor: colors.primary },
                    right && { backgroundColor: colors.ok, borderColor: colors.ok }, wrong && { backgroundColor: colors.danger, borderColor: colors.danger }]}>
                    <Text style={[st.letterText, (picked || right || wrong) && { color: colors.onFill }]}>{letter}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.optionText, out && st.optionOut, right && { color: colors.correctFg }, wrong && { color: colors.wrongFg }]}>{opt}</Text>
                    {stats?.[i] ? (
                      <View style={st.statRow} accessibilityLabel={`${stats[i].percentage}% chose this`}>
                        <View style={st.statTrack}><View style={[st.statFill, { width: `${stats[i].percentage}%` }]} /></View>
                        <Text style={st.statPct}>{stats[i].percentage}%</Text>
                      </View>
                    ) : null}
                    {shown && q.option_explanations?.[opt] ? <ReadingText selectable style={st.optionWhy}>{q.option_explanations[opt]}</ReadingText> : null}
                  </View>
                </Pressable>
                {!marked ? (
                  <Pressable onPress={() => toggleRuledOut(i)} style={[st.ruleOut, out && st.ruleOutOn]} hitSlop={4} accessibilityRole="button"
                    accessibilityState={{ selected: out }} accessibilityLabel={`${out ? "Bring back" : "Rule out"} option ${letter}`}>
                    <Text style={[st.ruleOutText, out && st.ruleOutTextOn]}>ab</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>

        {answerOut ? (
          <Pressable onPress={toggleStats} style={st.statsToggle} accessibilityRole="button" accessibilityState={{ selected: showStats }}>
            <Text style={st.statsToggleText}>{showStats ? "Hide stats" : "Show stats"}</Text>
          </Pressable>
        ) : null}
        {shown && (q.explanation || q.explanation_image_path) ? (
          <View style={st.expl}>
            {/* The title, and for a long explanation a quiet Copy of its words (components/CopyText). */}
            <View style={st.explHead}>
              <Text style={st.explTitle}>{mine == null || mine === "" ? "Answer" : mine === q.correct_answer ? "Correct" : `The answer is ${q.correct_answer}`}</Text>
              {offersCopy(q.explanation) ? (
                <CopyText words={() => explanationWords(q.explanation, q.key_points)} label="Copy explanation" style={st.explCopy} testID="copy-explanation" />
              ) : null}
            </View>
            {q.explanation ? <Markdown size={15.5} attemptId={attemptId}>{q.explanation}</Markdown> : null}
            {q.explanation_image_path ? <AuthImage path={q.explanation_image_path} attemptId={attemptId} /> : null}
            {q.key_points?.length ? (
              <View style={{ marginTop: 6 }}>
                <Text style={st.keyTitle}>Key points</Text>
                {q.key_points.map((k, i) => <ReadingText key={i} selectable style={st.key}>• {k.text}</ReadingText>)}
              </View>
            ) : null}
          </View>
        ) : null}

        {closed && isStudy ? (
          <View style={st.done}>
            <Icon name="tickFill" size={40} color={colors.ok} />
            <Text style={st.doneTitle}>Session complete</Text>
            <Text style={st.doneText}>{answeredCount ? `${Math.round((100 * correctCount) / answeredCount)}% correct` : "Nothing answered"}</Text>
            <Button kind="primary" label="View results" icon="chart" onPress={leave} style={{ alignSelf: "stretch", marginTop: 12 }} testID="view-results" />
          </View>
        ) : null}
      </ScrollView>

      <View style={st.foot}>
        <View style={st.footIn}>
          <Pressable onPress={() => { if (idx > 0) { tap(); setIdx((i) => Math.max(0, i - 1)); } }} disabled={idx === 0}
            style={[st.prev, idx === 0 && { opacity: 0.4 }]} accessibilityLabel="Previous question">
            <Icon name="left" />
          </Pressable>
          {isStudy && !shown && !closed ? (
            <Button label="Show answer" icon="eye" small onPress={showAnswer} style={{ flex: 1 }} />
          ) : isStudy && shown && !closed && mine != null ? (
            <Button label="Try again" icon="reset" small onPress={resetQuestion} style={{ flex: 1 }} />
          ) : null}
          {!isStudy && last && !closed ? (
            <Button kind="primary" label="End block" icon="check" small busy={submitting} onPress={confirmHandIn} style={{ flex: 1 }} testID="end-block" />
          ) : (
            // At the end Next leaves, to the session's page, as on the website.
            <Button kind="primary" label="Next" small onPress={() => (last ? leave() : setIdx((i) => Math.min(questions.length - 1, i + 1)))} style={{ flex: 1 }} />
          )}
        </View>
      </View>

      <Sheet open={tool != null} onClose={() => setTool(null)} onClosed={after.closed} tall={tool === "labs" || tool === "feedback"}
        title={tool === "labs" ? "Lab values" : tool === "calc" ? "Calculator" : tool === "feedback" ? "Give feedback" : "Tools"}>
        {tool === "labs" ? <LabValues /> : tool === "calc" ? <Calculator /> : tool === "feedback" ? <QuestionFeedback questionId={q.id} /> : (
          <View style={{ paddingVertical: 6 }}>
            {!isStudy && !closed ? <SheetAction icon="timer" label="Pause" onPress={() => { setTool(null); after.then(() => setPaused(true)); }} /> : null}
            <SheetAction icon="flask" label="Lab values" onPress={() => setTool("labs")} />
            <SheetAction icon="calc" label="Calculator" onPress={() => setTool("calc")} />
            {/* Not while an exam is being sat, as on the website. */}
            {isStudy || closed ? <SheetAction icon="flag" label="Give feedback" onPress={() => setTool("feedback")} /> : null}
          </View>
        )}
      </Sheet>

      <Modal visible={paused && !isStudy && !closed} animationType="fade" onRequestClose={() => setPaused(false)}>
        <View style={st.cover}>
          <Text style={st.coverTitle}>Exam Paused</Text>
          <Button kind="primary" label="Return to exam" onPress={() => { setPaused(false); imHere(); }} style={{ alignSelf: "stretch" }} />
        </View>
      </Modal>

      <Modal visible={(away.asking || away.away) && askShown && !paused} animationType="fade" onRequestClose={imHere}>
        <View style={st.cover}>
          <Text style={st.coverTitle}>Still there?</Text>
          <Button kind="primary" label="I'm here — carry on" onPress={imHere} style={{ alignSelf: "stretch" }} />
        </View>
      </Modal>

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)} onDismiss={after.closed}>
        <Pressable style={st.backdrop} onPress={() => setConfirming(false)}>
          <Pressable style={st.map} onPress={() => {}}>
            {/* The website's End Block dialog, in its words. */}
            <Text style={st.mapTitle}>{unanswered ? "Warning - This block is incomplete!" : "End Block"}</Text>
            {unanswered ? (
              <>
                <Text style={st.confirmText}>Number of unanswered items in this block: {unanswered}</Text>
                <Text style={[st.confirmText, { marginTop: 8 }]}>You will be able to resume, however we do not recommend this as this deviates from your exam day experience.</Text>
              </>
            ) : <Text style={st.confirmText}>{allAnswered(questions.length)}</Text>}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <Button label="End Block" busy={submitting} onPress={() => { setConfirming(false); handIn(); }} style={{ flex: 1 }} testID="end-block-confirm" />
              <Button kind="primary" label="Remain in Block" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={mapOpen} transparent animationType="fade" onRequestClose={() => setMapOpen(false)} onDismiss={after.closed}>
        <Pressable style={st.backdrop} onPress={() => setMapOpen(false)}>
          <Pressable style={st.map} onPress={() => {}}>
            <Text style={st.mapTitle}>Questions</Text>
            <View style={st.mapGrid}>
              {questions.map((x, i) => (
                <Pressable key={x.id} onPress={() => { setIdx(i); setMapOpen(false); }}
                  style={[st.cell, answers[x.id] != null && st.cellDone, i === idx && st.cellNow]}>
                  <Text style={[st.cellText, answers[x.id] != null && { color: colors.onFill }]}>{i + 1}</Text>
                </Pressable>
              ))}
            </View>
            {!closed ? <Button kind="primary" label="End block" icon="check" onPress={() => { setMapOpen(false); after.then(confirmHandIn); }} style={{ marginTop: 14 }} /> : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Header({ title, sub, onClose, right }: { title: string; sub?: string; onClose: () => void; right?: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.head}>
      <Pressable onPress={onClose} style={st.iconBtn} accessibilityLabel="Close"><Icon name="x" /></Pressable>
      <View style={{ flex: 1 }}>
        <Text style={st.headTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={st.headSub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  headTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  headSub: { color: colors.muted, fontSize: 13 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  clock: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.fill, borderRadius: 999, paddingHorizontal: 10, height: 32 },
  clockText: { color: colors.text, fontWeight: "700", fontVariant: ["tabular-nums"] },
  progress: { height: 3, backgroundColor: colors.strong },
  progressFill: { height: 3, backgroundColor: colors.primary },
  waiting: { gap: 2, paddingHorizontal: gutter, paddingVertical: 10, backgroundColor: colors.warnBg, borderBottomWidth: 1, borderBottomColor: colors.warnBd },
  waitingTitle: { color: colors.warnFg, fontWeight: "800", fontSize: 15 },
  waitingText: { color: colors.warnFg, fontSize: 14, lineHeight: 19 },
  crumbs: { color: colors.muted, fontSize: 13, marginBottom: 8, fontWeight: "600" },
  option: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card },
  optionPicked: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionRight: { borderColor: colors.correctBd, backgroundColor: colors.correctBg },
  optionWrong: { borderColor: colors.wrongBd, backgroundColor: colors.wrongBg },
  letter: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: -1 },
  letterText: { color: colors.muted, fontWeight: "800", fontSize: 13.5 },
  optionText: { color: colors.text, fontSize: 16, lineHeight: 22 },
  optionWhy: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  optionOut: { opacity: 0.4, textDecorationLine: "line-through" },
  statRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  statTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.strong, overflow: "hidden" },
  statFill: { height: 6, borderRadius: 3, backgroundColor: colors.subtle },
  statPct: { color: colors.muted, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"], minWidth: 44, textAlign: "right" },
  statsToggle: { alignSelf: "flex-end", marginTop: 12, paddingHorizontal: 10, height: 32, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  statsToggleText: { color: colors.text, fontWeight: "700", fontSize: 13.5 },
  ruleOut: { width: 38, minHeight: 38, marginTop: 6, borderRadius: 8, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  ruleOutOn: { borderColor: colors.wrongBd, backgroundColor: colors.wrongBg },
  ruleOutText: { color: colors.subtle, fontSize: 13.5, fontWeight: "700", fontStyle: "italic" },
  ruleOutTextOn: { color: colors.wrongFg, textDecorationLine: "line-through" },
  tipBtn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", height: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  tipBtnOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  tipBtnText: { color: colors.text, fontWeight: "700", fontSize: 14 },
  tip: { flexDirection: "row", gap: 10, marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1, backgroundColor: colors.explBg, borderColor: colors.explBd },
  tipMark: { fontSize: 18, color: colors.muted },
  cover: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 28, gap: 18 },
  coverTitle: { color: colors.text, fontSize: 24, fontWeight: "800" },
  expl: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: colors.explBg, borderLeftWidth: 4, borderLeftColor: colors.explBd },
  explHead: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 8 },
  explTitle: { flex: 1, color: colors.text, fontSize: 16.5, fontWeight: "800" },
  // Level with the title's first line, its edge on the box's padding.
  explCopy: { marginTop: -8, marginRight: -8 },
  keyTitle: { color: colors.text, fontWeight: "800", marginBottom: 4 },
  key: { color: colors.text, fontSize: 15, lineHeight: 21, marginBottom: 3 },
  done: { marginTop: 20, padding: 18, borderRadius: 14, backgroundColor: colors.card, alignItems: "center", ...shadow(colors) },
  doneTitle: { color: colors.text, fontSize: 20, fontWeight: "800", marginTop: 8 },
  doneText: { color: colors.muted, fontSize: 15.5, marginTop: 4 },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, flexDirection: "row", gap: 10, padding: 12 },
  prev: { width: 44, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  map: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 34 },
  mapTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 12 },
  confirmText: { color: colors.muted, fontSize: 15.5, lineHeight: 22 },
  mapGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { width: 44, height: 44, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  cellDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  cellNow: { borderColor: colors.text, borderWidth: 2.5 },
  cellText: { color: colors.text, fontWeight: "700" },
}));
