// Studying cards the website's way (frontend/src/pages/FlashcardStudyPage.jsx),
// laid out for a phone: tap the card for the answer, then Again, Hard, Good
// or Easy, each saying when the card comes back; or swipe left for Again and
// right for Good. A press moves on at once and is saved behind, kept on the
// phone until the server has it; a card answered Again comes back inside the
// sitting; Undo takes the last press back; ⋯ buries or suspends a card.
// Opened four ways (Today, a deck, Before the exam, custom study): see lib/study.ts.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from "react-native";
import * as Crypto from "expo-crypto";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";

import { DiagramFace, ListRecallStudy, MatchingStudy, OcclusionImage, OrderingStudy, TableCloze } from "@/components/CardFaces";
import { Icon } from "@/components/Icon";
import { ModalScreen } from "@/components/ModalScreen";
import { KeyboardRoom, useFieldInView } from "@/components/KeyboardRoom";
import { AuthImage } from "@/components/Figure";
import { HighlightLegend, Markdown } from "@/components/Markdown";
import { Sheet, SheetAction } from "@/components/Sheet";
import { Button, ErrorBox, Loading, tap } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { autoMatchList, resultLine, sameAnswer, type Answer } from "@/lib/grading";
import { plainWikiText } from "@/lib/highlights";
import { useOnline } from "@/lib/net";
import { attempted, enqueue, flush, onChange, pending, sending, waitingFor, withdraw } from "@/lib/outbox";
import * as S from "@/lib/sitting";
import { flagCard, loadStudy, reviewPath, undoRating, type Loaded, type StudyParams } from "@/lib/study";
import { gutter, makeStyles, shadow, useColors, page } from "@/lib/theme";

type Rater = { rating: number; label: string; color: string; when?: string };

// Anki's four, in Anki's order and colours (`anki`); custom study records
// nothing: a card is seen again at the end of the run, or done with
// (`custom`). Built once per scheme.
const useRaters = makeStyles((colors): { anki: Rater[]; custom: Rater[] } => ({
  anki: [
    { rating: 1, label: "Again", color: colors.danger },
    { rating: 2, label: "Hard", color: colors.warnFg },
    { rating: 3, label: "Good", color: colors.ok },
    { rating: 4, label: "Easy", color: colors.primary },
  ],
  custom: [
    { rating: 1, label: "Again", color: colors.danger, when: "see again" },
    { rating: 3, label: "Got it", color: colors.ok, when: "done" },
  ],
}));
// Cards whose answer is shown by their own face rather than as the back.
const SELF_ANSWERING = ["ordering", "matching", "list_recall"];
// Cards checked on the phone: the result is shown, the rating is the learner's.
const CHECKED = ["ordering", "matching", "list_recall"];
// How far a finger must travel sideways, once the answer is up, to count as a swipe.
const SWIPE_PX = 80;
const LEECH = "Suspended as a leech: eight lapses.";

const fresh = (card: S.StudyCard | null): Answer => ({ arrangement: card?.ordering?.shuffled || [], chosen: {}, typed: "", marks: [] });

export default function Review() {
  const params = useLocalSearchParams<StudyParams>();
  const qc = useQueryClient();
  const online = useOnline();
  const tz = useMemo(() => new Date().getTimezoneOffset(), []);
  const custom = params.custom !== undefined;
  const cram = !custom && !!params.deck && params.all === "1";
  const query = useQuery({
    queryKey: ["study", params.deck || "", params.all || "", params.exam || "", params.decks || "", params.custom ?? null, params.order || ""],
    queryFn: () => loadStudy(params, tz), staleTime: Infinity, gcTime: 0, retry: 1, refetchOnWindowFocus: false,
    // Loaded once per sitting: the app's refreshes leave it alone (see _layout).
    meta: { sitting: true },
  });

  const close = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["queue-summary"] });
    qc.invalidateQueries({ queryKey: ["decks-mine"] });
    router.back();
  }, [qc]);

  if (query.error) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    const final = status === 422 || status === 403 || status === 404;
    const message = status === 403 || status === 404 ? "That deck isn't on your list." : (query.error as Error).message || "That search cannot be read.";
    return <Shell title={custom ? "Custom study" : "Study"} onClose={close}><ErrorBox message={message} onRetry={final ? undefined : () => query.refetch()} /></Shell>;
  }
  if (!query.data) return <Shell title="Study" onClose={close}>{online ? <Loading /> : <ErrorBox message="You're offline" />}</Shell>;
  return <Player key={query.dataUpdatedAt} loaded={query.data} custom={custom} cram={cram} tz={tz} onClose={close} />;
}

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const colors = useColors();
  const st = useStyles();
  return (
    <ModalScreen background={colors.bg}>
      <View style={st.head}>
        <Pressable onPress={onClose} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Exit study"><Icon name="x" /></Pressable>
        <Text style={st.headTitle} numberOfLines={1}>{title}</Text>
      </View>
      {children}
    </ModalScreen>
  );
}

function Player({ loaded, custom, cram, tz, onClose }: { loaded: Loaded; custom: boolean; cram: boolean; tz: number; onClose: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const raters = useRaters();
  const online = useOnline();
  const [sitting, setSitting] = useState(loaded.sitting);
  // The sitting as it stands, for a save that lands after the screen has moved on.
  const latest = useRef(sitting);
  const commit = useCallback((next: S.Sitting) => { latest.current = next; setSitting(next); }, []);
  const [now, setNow] = useState(S.clock);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  // What has been done to the card on screen (an ordering arranged, a list typed), kept with its card.
  const [worked, setWorked] = useState<{ id: number | null; answer: Answer }>({ id: null, answer: fresh(null) });
  const [typed, setTyped] = useState("");
  const [typedCorrect, setTypedCorrect] = useState(false);
  const [menu, setMenu] = useState(false);
  const [waiting, setWaiting] = useState(pending());
  const shownAt = useRef(0);
  const scroller = useRef<ScrollView>(null);
  const fieldInView = useFieldInView(scroller);

  // A clock for the learning cards waiting for their step.
  useEffect(() => {
    const timer = setInterval(() => setNow(S.clock()), 15_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => onChange(() => setWaiting(pending())), []);

  const card = S.current(sitting, now);
  const answer = card && worked.id === card.id ? worked.answer : fresh(card);
  const setAnswer = (change: (a: Answer) => Answer) => { if (card) setWorked({ id: card.id, answer: change(answer) }); };
  // Each card starts at its top, its time counted from when it is put up.
  useEffect(() => {
    shownAt.current = S.clock();
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [card?.id]);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [flipped]);

  const nextFace = () => { setFlipped(false); setTyped(""); setNow(S.clock()); };

  const reveal = () => {
    if (!card || flipped) return;
    tap();
    setFlipped(true);
    if (card.card_type === "type_in") setTypedCorrect(sameAnswer(typed, card.back));
    if (card.card_type === "list_recall") setAnswer((a) => ({ ...a, marks: autoMatchList((card.list?.items || []).map((i) => plainWikiText(i)), a.typed) }));
  };

  // The server's answer to a press, once it lands, puts the guess right.
  const saved = useCallback((clientId: string, data: unknown, error?: ApiError) => {
    if (error) { setNotice("That rating did not save: the card is no longer in your decks."); return; }
    const s = latest.current;
    const { sitting: next, leech } = S.settle(s, clientId, (data || {}) as S.Verdict, S.current(s, S.clock())?.id ?? null);
    if (next !== s) commit(next);
    if (leech) setNotice(LEECH);
  }, [commit]);

  const rate = (rating: number) => {
    if (!card || !flipped || busy) return;
    tap();
    if (custom) { commit(S.rateCustom(latest.current, card, rating)); nextFace(); return; }
    const clientId = Crypto.randomUUID();
    // Kept on the phone before it is sent, so a closed app or a lost signal loses nothing.
    enqueue(clientId, "POST", reviewPath(card.id), S.pressBody(rating, clientId, shownAt.current), (data, error) => saved(clientId, data, error));
    commit(S.rate(latest.current, card, rating, clientId));
    setNotice("");
    nextFace();
  };

  const undo = async () => {
    const last = latest.current.trail[latest.current.trail.length - 1];
    if (!last || busy) return;
    tap();
    const restore = () => { commit(S.undone(latest.current)); nextFace(); setNotice("Last rating undone."); };
    if (last.local) { restore(); return; }
    // Not sent yet: taking it back is not sending it.
    if (last.clientId && !sending(last.clientId) && await withdraw(last.clientId)) { restore(); return; }
    setBusy(true);
    try {
      // On its way: let it land, then take it back on the server.
      if (last.clientId && sending(last.clientId)) await attempted(last.clientId);
      if (last.clientId && await withdraw(last.clientId)) { restore(); return; }
      await undoRating(last.cardId);
      restore();
    } catch { setNotice("Nothing to undo."); } finally { setBusy(false); }
  };

  const flag = async (what: "bury" | "suspend") => {
    setMenu(false);
    if (!card || busy || custom) return;
    setBusy(true);
    try {
      // A press on this card still waiting would land after the flag and clear it, so it goes first.
      if (waitingFor(reviewPath(card.id))) await flush();
      await flagCard(card.id, what, tz);
      commit(S.flagged(latest.current, card));
      nextFace();
      setNotice(what === "suspend" ? "Suspended." : "Buried until tomorrow.");
    } catch { setNotice("Could not do that just now."); } finally { setBusy(false); }
  };

  // Swipes, once the answer is up: left is Again, right is Good. Only a
  // clearly sideways stroke counts, so scrolling a long answer never rates.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState(0);
  const onTouchStart = (e: GestureResponderEvent) => { touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; };
  const onTouchMove = (e: GestureResponderEvent) => {
    const start = touch.current;
    if (!start || !flipped) return;
    const dx = e.nativeEvent.pageX - start.x;
    if (Math.abs(dx) > Math.abs(e.nativeEvent.pageY - start.y)) setDrag(Math.max(-140, Math.min(140, dx)));
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    const start = touch.current;
    touch.current = null;
    setDrag(0);
    if (!start || !flipped) return;
    const dx = e.nativeEvent.pageX - start.x;
    const dy = e.nativeEvent.pageY - start.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dy) < Math.abs(dx) * 0.6) rate(dx < 0 ? 1 : 3);
  };

  const c = sitting.counts;
  const head = (
    <View style={st.head}>
      <Pressable onPress={onClose} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Exit study"><Icon name="x" /></Pressable>
      <View style={{ flex: 1 }}>
        <Text style={st.headTitle} numberOfLines={1}>{loaded.title}{cram ? " · every card" : ""}</Text>
        {custom ? (
          <Text style={st.meta}>{sitting.main.length} left{sitting.done > 0 ? ` · ${sitting.done} done` : ""} · not recorded</Text>
        ) : (
          <Text style={st.meta}>
            <Text style={{ color: colors.primary }}>{c.new} new</Text>{" · "}
            <Text style={{ color: colors.danger }}>{c.learning} learning</Text>{" · "}
            <Text style={{ color: colors.ok }}>{c.review} to review</Text>
            {sitting.done > 0 ? ` · ${sitting.done} done` : ""}
          </Text>
        )}
      </View>
      <Pressable onPress={undo} disabled={!sitting.trail.length || busy} style={[st.undo, (!sitting.trail.length || busy) && { opacity: 0.4 }]}
        accessibilityRole="button" accessibilityLabel="Undo">
        <Icon name="reset" size={18} color={colors.primary} /><Text style={st.undoText}>Undo</Text>
      </Pressable>
    </View>
  );

  const banner = !online && !custom && waiting > 0 ? (
    <View style={st.offline} accessibilityRole="alert">
      <Text style={[st.offlineText, { fontWeight: "700" }]}>Offline · {waiting} answer{waiting === 1 ? "" : "s"} waiting to send</Text>
    </View>
  ) : null;

  if (!card) {
    return (
      <ModalScreen background={colors.bg}>
        {head}
        {banner}
        {notice ? <Text style={st.notice} accessibilityRole="alert">{notice}</Text> : null}
        <Finished sitting={sitting} loaded={loaded} custom={custom} cram={cram} now={now} />
      </ModalScreen>
    );
  }

  const type = card.card_type;
  const question = card.question_image || null;
  const showQuestionPicture = !!question && type !== "occlusion";
  // The back repeats the question above a rule, except for the cards that are their own question.
  const askedAbove = flipped && !["cloze", "occlusion", ...SELF_ANSWERING].includes(type);
  const pictureAbove = showQuestionPicture && askedAbove;
  const result = flipped && CHECKED.includes(type) ? resultLine(type, card, answer) : "";
  const buttons = custom ? raters.custom : raters.anki;
  const when = (b: Rater) => b.when ?? card.labels?.[String(b.rating)] ?? "";

  return (
    <ModalScreen background={colors.bg}>
      {head}
      {banner}
      <KeyboardRoom>
        <View onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={() => { touch.current = null; setDrag(0); }}
          style={[st.stage, drag ? { transform: [{ translateX: drag }, { rotate: `${drag / 40}deg` }] } : null]}>
          <ScrollView ref={scroller} {...fieldInView} style={st.card} contentContainerStyle={{ padding: 18, paddingBottom: 26 }} keyboardShouldPersistTaps="handled">
            {/* A card's words are not selectable (Markdown's `selectable`): the
                card is tapped to turn and swiped to rate, and a text view on
                the iPhone would take those touches from it. */}
            <Pressable onPress={reveal} disabled={flipped} accessibilityLabel={flipped ? undefined : "Card. Tap to show the answer"}>
              <Text style={st.kicker}>{flipped ? "Answer" : "Question"}{card._kind === "new" ? " · new" : ""}</Text>
              {askedAbove ? (
                <>
                  <Markdown size={17} selectable={false}>{card.front}</Markdown>
                  {pictureAbove ? <AuthImage path={question} /> : null}
                  <View style={st.rule} />
                </>
              ) : null}
              {/* Before the reveal a reference on the question is its words only: an article could hold the answer. */}
              {SELF_ANSWERING.includes(type) || type === "diagram_cloze" || type === "table_cloze"
                ? <Markdown size={18} selectable={false}>{flipped ? card.front : plainWikiText(card.front)}</Markdown>
                : <Markdown size={18} selectable={false}>{flipped ? (type !== "occlusion" ? card.back : card.front) : plainWikiText(card.front)}</Markdown>}
              {flipped && (type === "diagram_cloze" || type === "table_cloze" || type === "occlusion") && card.back ? <Text style={st.clozeAnswer}>{plainWikiText(card.back)}</Text> : null}
              {flipped && type === "cloze" && card.cloze_answer ? <Text style={st.clozeAnswer}>{plainWikiText(card.cloze_answer)}</Text> : null}
              {flipped && card.note ? <View style={st.note}><Markdown size={15.5} selectable={false}>{card.note}</Markdown></View> : null}
            </Pressable>
            {type === "occlusion" && card.image_path && card.occlusion ? (
              <Pressable onPress={reveal} disabled={flipped}>
                <OcclusionImage src={card.image_path} masks={card.occlusion.masks || []} index={card.occlusion.index || 0} asked={card.occlusion.asked}
                  mode={card.occlusion.mode || "hide_one"} revealed={flipped} />
              </Pressable>
            ) : null}
            {type === "diagram_cloze" && card.diagram ? <DiagramFace svg={flipped ? card.diagram.back_svg : card.diagram.front_svg} credit={card.diagram.credit} /> : null}
            {type === "table_cloze" && card.table ? <TableCloze columns={card.table.columns} rows={card.table.rows} cells={card.table.cells || []} revealed={flipped} /> : null}
            {type === "ordering" && card.ordering ? (
              <OrderingStudy items={card.ordering.items} arrangement={answer.arrangement} revealed={flipped} onArrange={(arrangement) => setAnswer((a) => ({ ...a, arrangement }))} />
            ) : null}
            {type === "matching" && card.matching ? (
              <MatchingStudy pairs={card.matching.pairs} shuffled={card.matching.shuffled} chosen={answer.chosen} revealed={flipped} onChoose={(chosen) => setAnswer((a) => ({ ...a, chosen }))} />
            ) : null}
            {type === "list_recall" && card.list ? (
              <ListRecallStudy items={card.list.items} typed={answer.typed} marks={answer.marks} revealed={flipped}
                onType={(t) => setAnswer((a) => ({ ...a, typed: t }))} onMark={(marks) => setAnswer((a) => ({ ...a, marks }))} />
            ) : null}
            {result ? <Text style={st.score}>{result}</Text> : null}
            <HighlightLegend texts={flipped ? [card.front, card.back, card.extra, card.note] : [card.front]} />
            {type === "type_in" ? (
              <View style={{ marginTop: 12, gap: 6 }}>
                <TextInput style={st.typeIn} value={typed} editable={!flipped} onChangeText={setTyped} onSubmitEditing={reveal}
                  placeholder="Type the answer" placeholderTextColor={colors.subtle} accessibilityLabel="Your answer" autoCorrect={false} returnKeyType="done" />
                {flipped ? <Text style={{ color: typedCorrect ? colors.correctFg : colors.wrongFg, fontWeight: "700" }}>{typedCorrect ? "Correct" : `You typed: ${typed || "(nothing)"}`}</Text> : null}
              </View>
            ) : null}
            {showQuestionPicture && !pictureAbove ? <AuthImage path={question} /> : null}
            {card.answer_image && flipped ? <AuthImage path={card.answer_image} /> : null}
            {flipped && card.extra ? <View style={st.extra}><Markdown size={15.5} selectable={false}>{card.extra}</Markdown></View> : null}
          </ScrollView>
          {notice ? (
            <View style={st.floating} accessibilityRole="alert">
              <Text style={st.floatingText}>{notice}</Text>
              <Pressable onPress={() => setNotice("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss"><Icon name="x" size={18} color={colors.onNavyMuted} /></Pressable>
            </View>
          ) : null}
        </View>

        <View style={st.foot}>
          <View style={st.footIn}>
            {flipped ? (
              <View style={{ flexDirection: "row", gap: 6, flex: 1 }}>
                {buttons.map((b) => (
                  <Pressable key={b.rating} onPress={() => rate(b.rating)} disabled={busy} style={[st.rate, { borderColor: b.color }]}
                    accessibilityRole="button" accessibilityLabel={when(b) ? `${b.label}, ${when(b)}` : b.label}>
                    <Text style={st.rateWhen}>{when(b)}</Text>
                    <Text style={[st.rateLabel, { color: b.color }]}>{b.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Button kind="primary" label="Show answer" onPress={reveal} style={{ flex: 1 }} />
            )}
            <Pressable onPress={() => { tap(); setMenu(true); }} style={st.more} accessibilityRole="button" accessibilityLabel="More actions">
              <Icon name="more" size={22} color={colors.muted} />
            </Pressable>
          </View>
        </View>
      </KeyboardRoom>

      <Sheet open={menu} title="This card" onClose={() => setMenu(false)}>
        <View style={{ paddingVertical: 6 }}>
          {!custom ? (
            <>
              <SheetAction icon="clock" label="Bury until tomorrow" onPress={() => flag("bury")} />
              <SheetAction icon="eye" label="Suspend from reviews" onPress={() => flag("suspend")} />
            </>
          ) : null}
          <SheetAction icon="x" label="Exit study" onPress={() => { setMenu(false); onClose(); }} />
        </View>
      </Sheet>
    </ModalScreen>
  );
}

/** What the website says when the sitting has nothing left to show. */
function Finished({ sitting, loaded, custom, cram, now }: { sitting: S.Sitting; loaded: Loaded; custom: boolean; cram: boolean; now: number }) {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const next = S.nextWaiting(sitting);
  const done = sitting.done;
  const cards = (n: number) => `${n} card${n === 1 ? "" : "s"}`;
  // As the website's links do: to the decks, or to custom study, wherever this sitting was opened from.
  const toDecks = () => {
    qc.invalidateQueries({ queryKey: ["queue-summary"] });
    qc.invalidateQueries({ queryKey: ["decks-mine"] });
    router.dismissTo("/cards");
  };
  const back = <Button kind="primary" label="Back to decks" onPress={toDecks} />;
  let heading: string;
  let text: string;
  let actions: ReactNode = back;
  if (custom) {
    heading = done > 0 ? "That is the lot" : "No cards match";
    text = done > 0 ? `You went through ${cards(done)}.` : "";
    actions = <><Button kind="primary" label="Another custom study" onPress={() => router.dismissTo("/custom-study")} /><Button label="Back to decks" onPress={toDecks} /></>;
  } else if (next != null) {
    heading = "Nothing more right now";
    text = `A card you are still learning comes back in ${S.until(next, now)}.`;
    actions = null;
  } else if (loaded.exam) {
    heading = done > 0 ? "Through the weakest cards" : "No cards met yet";
    text = [done > 0 ? `You rated ${cards(done)}.` : "", loaded.nextLearning ? `A learning card is due in ${S.until(loaded.nextLearning, now)}.` : ""].filter(Boolean).join(" ");
  } else {
    heading = done > 0 ? "Done for today" : "Nothing due";
    text = [done > 0 ? `You rated ${cards(done)}.` : "", loaded.nextLearning ? `A learning card is due in ${S.until(loaded.nextLearning, now)}.` : ""].filter(Boolean).join(" ");
    actions = (
      <>
        {back}
        {loaded.deckId && !cram ? <Button label="Study every card" onPress={() => router.replace({ pathname: "/review", params: { deck: String(loaded.deckId), all: "1" } })} /> : null}
        <Button label="Custom study" onPress={() => router.replace("/custom-study")} />
      </>
    );
  }
  return (
    <View style={st.done}>
      <Icon name="tickFill" size={54} color={colors.ok} />
      <Text style={st.doneTitle}>{heading}</Text>
      {text ? <Text style={st.doneText}>{text}</Text> : null}
      {actions ? <View style={{ alignSelf: "stretch", gap: 10, marginTop: 14 }}>{actions}</View> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  headTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 13.5, fontWeight: "600", marginTop: 1 },
  undo: { flexDirection: "row", alignItems: "center", gap: 4, height: 40, paddingHorizontal: 10, borderRadius: 10 },
  undoText: { color: colors.primary, fontWeight: "700", fontSize: 15 },
  offline: { marginHorizontal: gutter, marginBottom: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.warnBg },
  offlineText: { color: colors.warnFg, fontSize: 13.5 },
  stage: { ...page, flex: 1, paddingHorizontal: gutter, paddingBottom: 8 },
  card: { flex: 1, backgroundColor: colors.card, borderRadius: 16, ...shadow(colors) },
  floating: { position: "absolute", top: 10, left: gutter + 10, right: gutter + 10, flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, backgroundColor: colors.navy },
  floatingText: { flex: 1, color: colors.onNavy, fontSize: 14 },
  notice: { marginHorizontal: gutter, padding: 10, borderRadius: 10, backgroundColor: colors.card, color: colors.text, fontSize: 14.5 },
  kicker: { color: colors.subtle, fontSize: 12.5, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 8 },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  clozeAnswer: { marginTop: 6, color: colors.primary, fontWeight: "800", fontSize: 16.5 },
  note: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: colors.explBg },
  extra: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  score: { marginTop: 10, color: colors.text, fontWeight: "700", fontSize: 14.5 },
  typeIn: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 16, color: colors.text, backgroundColor: colors.card },
  foot: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  footIn: { ...page, flexDirection: "row", alignItems: "center", gap: 6, padding: 10 },
  rate: { flex: 1, height: 60, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  rateWhen: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  rateLabel: { fontWeight: "800", fontSize: 15 },
  more: { width: 44, height: 60, alignItems: "center", justifyContent: "center" },
  done: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 8 },
  doneTitle: { color: colors.text, fontSize: 22, fontWeight: "800", marginTop: 8, textAlign: "center" },
  doneText: { color: colors.muted, fontSize: 15.5, textAlign: "center", lineHeight: 22 },
}));
