// AI Mode, as the website's (frontend/src/pages/AiModePage.jsx): ask Dr Ike
// about anything in the library. An answer's sources are numbered: each
// number in the text is a citation mark (components/AiCite) that opens its
// source as the Sources list under the answer does (an article at its
// section), or for a PubMed paper shows the passage used with a way to
// PubMed; a clarifying question's choices are buttons; "Practise this"
// builds a session from what an answer rests on. Chats are kept, in a
// drawer laid out as the Tools app's (components/AiChatDrawer): searched,
// pinned, renamed and deleted there. Before anything is asked:
// Dr Ike's introduction and questions to start with, the study objective's
// own (GET /ai/intro; none of it is in the app). The whole chat goes to
// Dr Ike with each question, held to one length: near it the screen warns,
// over it asking stops and a new chat is offered; nothing is ever cut.
// Figures Dr Ike drew for an answer (draw_figure) sit under its text, kept
// with the message (components/AiFigures).
// The answer is written on the screen as Dr Ike writes it (lib/aiStream,
// POST …/messages/stream): what he is doing first ("Searching the library…",
// "Found 6 sources", "Drawing a figure…"), then the words, only the finished
// parts of the markdown (lib/streamMarkdown), figures and pictures as each is
// ready; the answer as kept then takes its place. The screen follows the end
// of the answer unless the person has scrolled up.
// An answer's words (and the question asked) are selectable a paragraph at
// a time (components/ReadingText); a long answer, once written, has a quiet
// Copy of all its words, its citations as [n] and its sources listed under
// them (components/CopyText).
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { AiFigures } from "@/components/AiFigures";
import { AiPictures } from "@/components/AiPictures";
import { AiChatDrawer, threadsQuery } from "@/components/AiChatDrawer";
import { CITE_SCHEME } from "@/components/AiCite";
import { PaperCard, PaperSource, type Paper } from "@/components/AiPaper";
import { Icon } from "@/components/Icon";
import { KeyboardRoom, useFieldInView } from "@/components/KeyboardRoom";
import { CopyText } from "@/components/CopyText";
import { Markdown } from "@/components/Markdown";
import { ReadingText } from "@/components/ReadingText";
import { ScreenHead } from "@/components/ScreenHead";
import { Sheet } from "@/components/Sheet";
import { Button, ErrorBox, Loading, tap } from "@/components/ui";
import type { AiFigure } from "@/lib/aiFigures";
import type { AiPicture } from "@/lib/aiPictures";
import { askAiStream, StreamDropped } from "@/lib/aiStream";
import { api, ApiError } from "@/lib/api";
import { conversationSize, lengthNotice, type Length } from "@/lib/conversationLength";
import { scrolled } from "@/lib/onScreen";
import { sessionTitle } from "@/lib/sessions";
import { citedSoFar, liveBlocks } from "@/lib/streamMarkdown";
import { useSteadyText } from "@/lib/steadyText";
import { FadeIn } from "@/components/FadeIn";
import { stripPictureMarkers, tailRoom } from "@/lib/aiReading";
import { offersCopy, plainText } from "@/lib/reading";
import { gutter, makeStyles, useColors, page } from "@/lib/theme";

// A PubMed source carries its paper (reference, passage, link); the rest are the library's own.
type Citation = { marker: string; kind: string; id: number | string; section_id?: string | null; title: string; paper?: Paper };
type Message = { id: number | string; role: "user" | "assistant"; content: string; options?: string[]; citations?: Citation[]; attachment?: string | null; figures?: AiFigure[]; pictures?: AiPicture[]; _key?: string };
/** The answer being written: what Dr Ike is doing, the answer so far, what it may cite, the figures and pictures ready. */
type Live = { key: string; status: string; text: string; sources: Citation[]; figures: AiFigure[]; pictures: AiPicture[] };
type Answered = { title: string; message: Message; conversation?: Length };
type Intro = { content: string; starters?: string[]; set_up?: boolean; exam_id?: number | null };

const CITATION = /[ \t]*\[\[(article|section|question|card|pubmed):([A-Za-z0-9#_-]+)\]\]/g;
const HALF_CITATION = /[ \t]*\[\[(?:(?!\]\])[\s\S])*$/;
const STARTERS_SHOWN = 4;
// The screen's own words until the server's first status arrives, a moment after asking.
const FIRST_STATUS = "Looking through your reading";
// The answer being written is drawn at most this often: smooth to read, far fewer renders than tokens.
const LIVE_MS = 60;
export default function AiMode() {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  // The chats, read as the screen opens so the drawer opens ready.
  useQuery(threadsQuery);
  // The objective's own; switching objective resets every query (exam.tsx).
  const intro = useQuery({ queryKey: ["ai-intro"], queryFn: () => api.get<Intro>("/ai/intro"), staleTime: 3_600_000 });
  const starters = (intro.data?.starters || []).filter((s) => typeof s === "string" && s.trim());
  const [activeId, setActiveId] = useState<number | null>(null);
  // AI Mode opens on a new chat at once, the past chats in the drawer, as the
  // website and the Tools assistant do (the owner, 2026-11-13): a chat is opened
  // only when it is picked, never the latest by itself.
  const threadId = activeId;
  const [messages, setMessages] = useState<Message[]>([]);
  // The chat those messages are from (null: a new one). Another chat's are
  // never shown, nor its questions sent, while the open one's are coming.
  const [owner, setOwner] = useState<number | null>(null);
  // A chat whose messages could not be read, until it is tried again.
  const [failed, setFailed] = useState<number | null>(null);
  const [tries, setTries] = useState(0);
  const [draft, setDraft] = useState("");
  // A question carried here from search (?ask=): put in the box, ready to
  // send, once per question.
  const { ask: asked } = useLocalSearchParams<{ ask?: string }>();
  // Set while rendering when the question changes (React's way to adjust
  // state to a prop), not in an effect, which drew the empty box first.
  const [askedSeen, setAskedSeen] = useState<string | undefined>(undefined);
  if (asked !== askedSeen) {
    setAskedSeen(asked);
    if (typeof asked === "string" && asked.trim()) setDraft(asked.trim());
  }
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [chats, setChats] = useState(false);
  const [more, setMore] = useState(false);
  // How long the open chat is, as the server last said, and whether the
  // server has refused a question for taking it over its length.
  const [length, setLength] = useState<Length | null>(null);
  const [full, setFull] = useState(false);
  const [practising, setPractising] = useState<number | string | null>(null);
  const [built, setBuilt] = useState<{ messageId: number | string; quizId: number; count: number } | null>(null);
  const scroll = useRef<ScrollView>(null);
  const fieldInView = useFieldInView(scroll);
  // Which thread's messages are on screen, and which ask is current: an
  // answer to an ask left behind (a new chat opened meanwhile) is dropped.
  const shown = useRef<number | null>(null);
  const askGen = useRef(0);
  // The answer being written, kept as the events arrive and drawn every LIVE_MS.
  const [live, setLive] = useState<Live | null>(null);
  const liveRef = useRef<Live | null>(null);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawLive = useCallback((now = false) => {
    if (now) {
      if (liveTimer.current) clearTimeout(liveTimer.current);
      liveTimer.current = null;
      setLive(liveRef.current && { ...liveRef.current });
      return;
    }
    if (liveTimer.current) return;
    liveTimer.current = setTimeout(() => { liveTimer.current = null; setLive(liveRef.current && { ...liveRef.current }); }, LIVE_MS);
  }, []);
  const endLive = useCallback(() => { liveRef.current = null; drawLive(true); }, [drawLive]);
  useEffect(() => () => { if (liveTimer.current) clearTimeout(liveTimer.current); }, []);
  // The screen is not dragged after the answer being written (lib/aiReading):
  // a sent question goes to the top once, and the answer grows under it.
  // `toQuestion`: scroll there once the question has been laid out.
  const toQuestion = useRef(false);
  const [viewH, setViewH] = useState(0);
  const [questionY, setQuestionY] = useState<number | null>(null);
  const [threadEnd, setThreadEnd] = useState(0);
  const threadBox = useRef(0);
  const tail = tailRoom(viewH, questionY, threadEnd);
  // Figures not yet seen look again as the thread scrolls (lib/onScreen).
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => { fieldInView.onScroll(e); scrolled(); };
  useEffect(() => {
    if (!toQuestion.current || questionY == null) return;
    toQuestion.current = false;
    // After the room under it is there, or a short thread cannot scroll.
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, questionY - gutter), animated: true }), 30);
  }, [questionY, tail]);

  useEffect(() => {
    if (threadId == null || shown.current === threadId) return;
    const id = threadId;
    shown.current = id;
    api.get<{ messages: Message[]; conversation?: Length }>(`/ai/conversations/${id}`)
      .then((d) => {
        if (shown.current !== id) return; // another chat was opened meanwhile
        // Kept open, as on the website, even when another chat moves to the top.
        setMessages(d.messages || []); setOwner(id); setActiveId(id);
        setLength(d.conversation || null); setFull(false);
        setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50);
      })
      .catch(() => {
        if (shown.current !== id) return;
        shown.current = null;
        setFailed(id);
      });
  }, [threadId, tries]);

  const open = (id: number) => {
    setChats(false);
    if (id === threadId && owner === id) return;
    // An answer still on its way stays in the chat it was asked in.
    askGen.current += 1;
    endLive();
    setSending(false); setError(""); setBuilt(null); setFailed(null); setActiveId(id); setTries((n) => n + 1);
    setLength(null); setFull(false);
  };
  const retry = () => { setFailed(null); setTries((n) => n + 1); };
  const startThread = () => {
    askGen.current += 1;
    shown.current = null;
    liveRef.current = null; setLive(null);
    setChats(false); setSending(false); setError(""); setBuilt(null); setActiveId(null); setMessages([]);
    setOwner(null); setFailed(null); setLength(null); setFull(false);
  };
  // Chats are separate per study objective (pedshub-go docs/ai-mode.md
  // "Threads"): the list is the current objective's, and another
  // objective's chat is not found. This screen stays mounted when the
  // objective is switched (exam.tsx resets every query), so the open chat,
  // which belongs to the objective left behind, is closed then: a new chat,
  // as on arriving here.
  const objective = intro.data?.exam_id;
  const objectiveSeen = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (objective === undefined) return; // still being read
    if (objectiveSeen.current !== undefined && objectiveSeen.current !== objective) {
      startThread();
    }
    objectiveSeen.current = objective;
  }, [objective]);
  // The chat picked is still coming (a new chat never waits on anything).
  const opening = threadId != null && owner !== threadId;

  // The open chat's length so far (the server's count, or the screen's own
  // before it has said), with the question being written.
  const spoken = length?.used ?? conversationSize(messages.filter((m) => !String(m.id).startsWith("pending-")));
  const notice = threadId == null ? null : lengthNotice({
    used: spoken, draft: draft.trim().length, limit: length?.limit, what: "chat", kept: "This one is kept.",
  });
  const blocked = threadId != null && (full || notice?.level === "over" || notice?.level === "draft");

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || sending || opening) return;
    if (threadId != null && (full || (length && spoken + question.length > length.limit))) return;
    const gen = ++askGen.current;
    const current = () => gen === askGen.current;
    setDraft(""); setError(""); setSending(true);
    setMessages((prev) => [...prev, { id: `pending-${gen}`, role: "user", content: question }]);
    const liveKey = `live-${gen}`;
    liveRef.current = { key: liveKey, status: "", text: "", sources: [], figures: [], pictures: [] };
    toQuestion.current = true;
    drawLive(true);
    // Each event, for this ask only: one left behind still runs to its end
    // (so the thread keeps the answer) but draws nothing here.
    const onEvent = (type: string, data: any) => {
      const now = liveRef.current;
      if (!current() || !now || now.key !== liveKey) return;
      if (type === "status") { now.status = String(data?.message || ""); drawLive(true); }
      else if (type === "sources") now.sources = Array.isArray(data?.sources) ? data.sources : [];
      else if (type === "text") { now.text = String(data?.text || ""); drawLive(); }
      else if (type === "delta") { now.text += String(data?.text || ""); drawLive(); }
      else if (type === "figure" && data?.figure) { now.figures = [...now.figures, data.figure]; drawLive(true); }
      else if (type === "picture" && data?.picture) { now.pictures = [...now.pictures, data.picture]; drawLive(true); }
    };
    try {
      let into = threadId;
      if (into == null) {
        const created = await api.post<{ id: number }>("/ai/conversations");
        into = created.id;
        if (current()) { shown.current = into; setActiveId(into); setOwner(into); }
      }
      let res: Answered;
      try {
        res = await askAiStream<Answered>(into, { message: question, image: null }, onEvent);
      } catch (e) {
        if (!(e instanceof StreamDropped)) throw e;
        // The connection dropped before the answer was done: the thread says
        // whether the server finished the turn and kept it.
        res = await recover(into, question, e);
      }
      qc.invalidateQueries({ queryKey: ["ai-threads"] });
      if (!current()) return; // the thread keeps the answer
      // In the place of the answer being written, under its key: nothing on
      // the screen is put up again; its sources and practice come under it.
      liveRef.current = null;
      if (liveTimer.current) clearTimeout(liveTimer.current);
      liveTimer.current = null;
      setLive(null);
      setMessages((prev) => [...prev, { ...res.message, _key: liveKey }]);
      setLength(res.conversation || null);
    } catch (e: any) {
      if (!current()) return;
      endLive();
      // Over the chat's length: the server's words say so, and asking stops
      // until the question (handed back below) is changed.
      if (e instanceof ApiError && e.status === 413) setFull(true);
      setError(e.message || "AI Mode is unavailable right now");
      setMessages((prev) => prev.filter((m) => !String(m.id).startsWith("pending-")));
      setDraft(question);
    } finally {
      if (current()) setSending(false);
    }
  };

  // After a dropped stream: the answer, if the thread kept one for this
  // question; otherwise the drop is the error, and the question goes back.
  const recover = async (into: number, question: string, dropped: unknown): Promise<Answered> => {
    const d = await api.get<{ title: string; messages: Message[]; conversation?: Length }>(`/ai/conversations/${into}`);
    const kept = d.messages || [];
    const last = kept[kept.length - 1];
    const asked = kept[kept.length - 2];
    if (last?.role === "assistant" && asked?.role === "user" && asked.content === question) {
      return { title: d.title, message: last, conversation: d.conversation };
    }
    throw dropped;
  };

  const practise = async (messageId: number | string) => {
    if (threadId == null) return;
    setPractising(messageId); setError("");
    try {
      const res = await api.post<{ quiz_id: number; count: number }>(`/ai/conversations/${threadId}/practice`,
        { message_id: messageId, title: sessionTitle("AI Mode session") });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      setBuilt({ messageId, quizId: res.quiz_id, count: res.count });
    } catch (e: any) {
      setError(e.message || "Could not build a session from this answer");
    }
    setPractising(null);
  };

  const blank = messages.length === 0 && !sending && !opening;
  // The thread as drawn: the messages, and the answer being written last.
  const drawn: (Message & { live?: Live })[] = live
    ? [...messages, { id: live.key, _key: live.key, role: "assistant", content: live.text, live }]
    : messages;
  // The last question asked, whose place the screen scrolls to.
  let lastAsked = -1;
  drawn.forEach((m, i) => { if (m.role === "user") lastAsked = i; });
  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHead title="AI Mode" right={
        <View style={{ flexDirection: "row" }}>
          <Pressable onPress={() => { tap(); startThread(); }} style={st.iconBtn} accessibilityLabel="New chat"><Icon name="edit" size={22} /></Pressable>
          <Pressable onPress={() => { tap(); setChats(true); }} style={st.iconBtn} accessibilityLabel="Chats" testID="ai-chats"><Icon name="lists" size={22} /></Pressable>
        </View>
      } />
      <KeyboardRoom>
        <ScrollView ref={scroll} contentContainerStyle={{ ...page, padding: gutter, gap: 14, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" {...fieldInView}
          onScroll={onScroll} scrollEventThrottle={32}
          onLayout={(e) => setViewH(Math.round(e.nativeEvent.layout.height))}>
          {opening ? (
            failed != null && failed === threadId ? <ErrorBox message="Could not open that conversation" onRetry={retry} /> : <Loading />
          ) : blank ? (
            <>
              <Text style={st.hero}>How can PedsHub help you today?</Text>
              {intro.data?.content?.trim() ? (
                <View style={st.answer} accessibilityLabel="Dr Ike introduces itself"><Markdown size={15.5}>{intro.data.content}</Markdown></View>
              ) : null}
              {starters.length > 0 && <View style={{ gap: 8 }}>
                {(more ? starters : starters.slice(0, STARTERS_SHOWN)).map((s) => (
                  <Pressable key={s} onPress={() => { tap(); ask(s); }} style={({ pressed }) => [st.starter, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                    <Icon name="sparkles" size={18} color={colors.primary} />
                    <Text style={st.starterText}>{s}</Text>
                  </Pressable>
                ))}
                {starters.length > STARTERS_SHOWN && <Pressable onPress={() => setMore(!more)} style={st.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }}>
                  <Text style={st.moreText}>{more ? "Show less" : "Show more"}</Text>
                </Pressable>}
              </View>}
            </>
          ) : <View style={{ gap: 14 }} onLayout={(e) => { const { y, height } = e.nativeEvent.layout; threadBox.current = y; setThreadEnd(Math.round(y + height)); }}>
            {drawn.map((m, i) => m.live ? (
            m.live.text || m.live.figures.length || m.live.pictures.length
              ? <Answer key={m._key} m={{ ...m, citations: citedSoFar(m.live.text, m.live.sources), figures: m.live.figures, pictures: m.live.pictures }}
                  live status={m.live.status || FIRST_STATUS}
                  chosen={null} locked onChoose={ask} practising={false} built={null}
                  onPractise={() => {}} onLater={() => {}} onStart={() => {}} />
              : <Thinking key={m._key} status={m.live.status} />
          ) : m.role === "user" ? (
            <View key={m.id} style={st.mine}
              onLayout={i === lastAsked ? (e) => setQuestionY(Math.round(threadBox.current + e.nativeEvent.layout.y)) : undefined}>
              <ReadingText selectable fit style={st.mineText}>{m.content}</ReadingText>
            </View>
          ) : !String(m.content || "").trim() ? (
            <View key={m._key || m.id} style={st.answer}>
              <Text style={st.note}>No answer came back.</Text>
              <Button small label="Ask again" disabled={sending} onPress={() => ask(messages[i - 1]?.content || "")} style={{ alignSelf: "flex-start", marginTop: 8 }} />
            </View>
          ) : (
            <Answer key={m._key || m.id} m={m}
              chosen={messages[i + 1]?.role === "user" ? messages[i + 1].content : null}
              locked={sending || i !== messages.length - 1} onChoose={ask}
              practising={practising === m.id} built={built?.messageId === m.id ? built : null}
              onPractise={() => practise(m.id)} onLater={() => setBuilt(null)}
              onStart={(quizId) => router.push({ pathname: "/session/[quizId]", params: { quizId: String(quizId) } })} />
          ))}
          </View>}
          {error ? <Text style={st.error} accessibilityRole="alert">{error}</Text> : null}
          {!blank && !opening ? <View style={{ height: tail }} testID="ai-tail" /> : null}
        </ScrollView>
        {notice || (full && threadId != null) ? (
          <View style={[st.length, blocked && st.lengthOver]} accessibilityRole={blocked ? "alert" : "text"} testID="ai-length">
            <Text style={[st.lengthText, blocked && { color: colors.danger }]}>
              {full
                ? "AI Mode refused that question: with it, this chat is over its length limit. Nothing was cut or sent. "
                  + "Shorten the question to ask it, or start a new chat. This one is kept."
                : notice?.text}
            </Text>
            <Button small label="New chat" onPress={() => { tap(); startThread(); }} />
          </View>
        ) : null}
        <View style={st.composer}>
          <View style={st.composerIn}>
            <TextInput style={st.input} value={draft} onChangeText={(text) => { setDraft(text); setFull(false); }} multiline placeholder="Ask about anything in your library…"
              placeholderTextColor={colors.subtle} accessibilityLabel="Ask AI Mode" testID="ai-ask-box" />
            <Button kind="primary" label={sending ? "Asking…" : "Ask"} small disabled={sending || opening || !draft.trim() || blocked} onPress={() => ask(draft)} />
          </View>
        </View>
      </KeyboardRoom>

      <AiChatDrawer open={chats} current={threadId} onClose={() => setChats(false)}
        onPick={open} onNew={() => { tap(); startThread(); }}
        onDeleted={(id) => { if (threadId === id) startThread(); }} onError={setError} />
    </SafeAreaView>
  );
}

/** An answer's words as Copy takes them: its text with each citation as [n]
 * (pictures' markers left out), then its sources by number, a paper by its
 * reference, as the Sources list under it reads. */
function answerWords(content: string, index: Map<string, number>, sources: Citation[]): string {
  const body = plainText(stripPictureMarkers(content)
    .replace(CITATION, (_all, kind, ref) => { const n = index.get(`[[${kind}:${ref}]]`); return n ? ` [${n}]` : ""; }));
  if (!sources.length) return body;
  const listed = sources.map((c, i) => `${i + 1}. ${c.kind === "pubmed" && c.paper ? c.paper.reference : c.title}`);
  return `${body}\n\nSources\n${listed.join("\n")}`;
}

/** A source opened from the Sources list or its mark in the text: an article at its section, a card in the cards. */
function openSource(c: Citation) {
  tap();
  if (c.kind === "article" || c.kind === "section") {
    router.push({ pathname: "/article/[ref]", params: { ref: String(c.id), ...(c.section_id ? { section: String(c.section_id) } : {}) } });
  } else if (c.kind === "card") router.push("/cards");
}

// `live`: still being written. It is revealed a word at a time at a steady
// pace (lib/steadyText), not in the lumps the stream brings it in, and only
// its finished parts are shown (lib/streamMarkdown): a table from its first
// whole row, then a row at a time; bold, code and links once they close.
// Each finished block is its own Markdown, drawn once and kept (Markdown is
// memoised on its text); only the growing last block is drawn again, and a
// block or table row new on the screen fades in (FadeIn; not under reduced
// motion). What Dr Ike is doing shows under it (`status`); its sources,
// options and practice come with the answer as kept.
function Answer({ m, chosen, locked, onChoose, practising, built, onPractise, onStart, onLater, live = false, status = "" }: {
  m: Message; chosen: string | null; locked: boolean; onChoose: (o: string) => void; practising: boolean;
  built: { quizId: number; count: number } | null; onPractise: () => void; onStart: (quizId: number) => void; onLater: () => void;
  live?: boolean; status?: string;
}) {
  const colors = useColors();
  const st = useStyles();
  const citations = m.citations || [];
  const sources = citations.filter((c) => c.kind !== "question");
  const index = new Map(sources.map((c, i) => [c.marker, i + 1]));
  // A PubMed paper's mark shows what was taken from it, in a sheet.
  const [paperShown, setPaperShown] = useState<{ n: number; paper: Paper } | null>(null);
  // The same function from one drawing to the next (Markdown's `cite`), so
  // an answer is not put up again on every render: it reads the sources as
  // they are now through a ref, which streaming changes as they arrive.
  const sourcesNow = useRef(sources);
  useEffect(() => { sourcesNow.current = sources; }, [sources]);
  const cite = useCallback((n: number) => {
    const c = sourcesNow.current[n - 1];
    if (!c) return;
    if (c.kind === "pubmed") { if (c.paper) { tap(); setPaperShown({ n, paper: c.paper }); } return; }
    openSource(c);
  }, []);
  // Each marker becomes a link to its number (CITE_SCHEME), which Markdown
  // draws as a citation mark in the line. The match takes the space before
  // the marker; a no-break space takes its place, so the mark stays on its
  // word's line, as on the website. A marker still being written (or cut
  // off) is dropped.
  const revealed = useSteadyText(m.content || "", live);
  const marked = stripPictureMarkers(revealed)
    .replace(CITATION, (_all, kind, ref) => { const n = index.get(`[[${kind}:${ref}]]`); return n ? `\u00a0[${n}](${CITE_SCHEME}${n})` : ""; })
    .replace(HALF_CITATION, "");
  return (
    <View style={st.answer}>
      {live
        // Keyed by place: a block stays the same as it grows, and only what
        // is new on the screen fades in.
        ? liveBlocks(marked).map((block, i) => (block
          ? <FadeIn key={i} fade><Markdown size={15.5} cite={cite} live>{block}</Markdown></FadeIn>
          : null))
        : <Markdown size={15.5} cite={cite}>{marked}</Markdown>}
      <AiFigures figures={m.figures} />
      <AiPictures pictures={m.pictures} />
      {live && status ? (
        // Under the words, where the answer grows: when it is done this goes and nothing above it moves.
        <View style={st.liveStatus} accessibilityRole="text" accessibilityLiveRegion="polite"><Pulse /><Text style={st.note}>{status}</Text></View>
      ) : null}
      {!live && m.options?.length ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          {m.options.map((o) => (
            <Pressable key={o} onPress={() => { tap(); onChoose(o); }} disabled={locked} accessibilityRole="button" accessibilityState={{ selected: chosen === o, disabled: locked }}
              style={[st.option, chosen === o && st.optionOn, locked && chosen !== o && { opacity: 0.55 }]}>
              <Text style={[st.optionText, chosen === o && { color: colors.primary }]}>{o}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!live && citations.length ? (
        <View style={{ gap: 6, marginTop: 10 }}>
          {sources.length ? <Text style={st.sourcesHead}>Sources ({sources.length})</Text> : null}
          {sources.map((c, i) => c.kind === "pubmed" && c.paper ? (
            <PaperSource key={c.marker} n={i + 1} paper={c.paper} />
          ) : (
            <Pressable key={c.marker} onPress={() => openSource(c)} style={st.source} accessibilityRole="link">
              <Text style={st.sourceNum}>{i + 1}</Text>
              <Text style={st.sourceTitle}>{c.title}</Text>
            </Pressable>
          ))}
          {built ? (
            <View style={st.built}>
              <Text style={st.builtTitle}>Your session is ready</Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button kind="primary" small label="Start now" onPress={() => onStart(built.quizId)} style={{ flex: 1 }} />
                <Button small label="Later" onPress={onLater} style={{ flex: 1 }} />
              </View>
            </View>
          ) : <Button small icon="play" label={practising ? "Building a session…" : "Practise this"} busy={practising} onPress={onPractise} style={{ alignSelf: "flex-start", marginTop: 4 }} />}
        </View>
      ) : null}
      {!live && offersCopy(m.content) ? (
        <CopyText words={() => answerWords(m.content || "", index, sources)} label="Copy answer" style={st.copy} testID="ai-copy" />
      ) : null}
      <Sheet open={!!paperShown} title={paperShown ? `Source ${paperShown.n}` : ""} onClose={() => setPaperShown(null)}>
        {paperShown ? <View style={{ padding: 16 }}><PaperCard paper={paperShown.paper} /></View> : null}
      </Sheet>
    </View>
  );
}

// What Dr Ike is doing before the answer's first words, in the server's
// words as he does it; the screen's own first words until they arrive. (It
// was phases on a timer: a guess, now that the server can say.)
function Thinking({ status }: { status: string }) {
  const st = useStyles();
  return (
    <View style={st.answer} accessibilityRole="progressbar" accessibilityLiveRegion="polite">
      <Text style={st.thinking}>Preparing your personalised answer…</Text>
      <View style={st.liveStatus}><Pulse /><Text style={st.note}>{status || FIRST_STATUS}</Text></View>
    </View>
  );
}

// A dot that breathes while Dr Ike works.
function Pulse() {
  const st = useStyles();
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setInterval(() => setOn((v) => !v), 550);
    return () => clearInterval(t);
  }, []);
  return <View style={[st.pulse, { opacity: on ? 1 : 0.3 }]} />;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  hero: { color: colors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.3, marginTop: 6 },
  answer: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 },
  mine: { alignSelf: "flex-end", maxWidth: "88%", backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  mineText: { color: colors.onFill, fontSize: 15.5, lineHeight: 21 },
  starter: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 },
  starterText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  moreBtn: { alignSelf: "flex-start", paddingVertical: 6 },
  moreText: { color: colors.primary, fontWeight: "700", fontSize: 14.5 },
  note: { color: colors.muted, fontSize: 14.5 },
  thinking: { color: colors.text, fontWeight: "800", fontSize: 15 },
  liveStatus: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  pulse: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  error: { color: colors.danger, fontSize: 14.5 },
  length: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.primarySoft, borderTopWidth: 1, borderTopColor: colors.border },
  lengthOver: { backgroundColor: colors.wrongBg },
  lengthText: { flex: 1, color: colors.text, fontSize: 13.5, lineHeight: 19 },
  option: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.card },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  sourcesHead: { color: colors.text, fontWeight: "800", fontSize: 14.5 },
  source: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 4 },
  sourceNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, color: colors.primary, textAlign: "center", lineHeight: 22, fontSize: 12.5, fontWeight: "800", overflow: "hidden" },
  sourceTitle: { flex: 1, color: colors.primary, fontSize: 14.5, fontWeight: "600", lineHeight: 20 },
  built: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.correctBg, marginTop: 6 },
  builtTitle: { color: colors.correctFg, fontWeight: "800", fontSize: 15 },
  // Under the answer's last line, its icon on the words' left edge.
  copy: { marginTop: 4, marginLeft: -8, marginBottom: -8 },
  composer: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  composerIn: { ...page, flexDirection: "row", alignItems: "flex-end", gap: 10, padding: 12 },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15.5, color: colors.text },
}));
