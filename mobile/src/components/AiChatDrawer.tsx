// AI Mode's chats drawer, laid out and behaving as the Tools app's
// (ped-ai mobile components/chat/ChatDrawer.tsx): it slides in from the left
// over the chat, 86% of the screen and at most 340 pt. At the top Search
// chats with ✎ (New chat; Cancel while searching) beside it, then the chats
// under Pinned and the date groups (lib/chatGroups), one line each, the open
// one tinted, and the signed-in person at the bottom (to More). A long press
// on a chat, or its ⋯ (on the open one), offers Rename, Pin / Unpin and
// Delete; so do its screen-reader actions.
//
// It closes on the scrim, a swipe to the left, picking a chat or ✎. Built on
// React Native's Animated and PanResponder (no new native module: the app
// updates over the air): 220 ms in and out, none when the phone asks for
// less motion. The drawer is a modal with a safe-area provider of its own:
// a view slid in from off screen inside a modal gets no safe area on an
// iPhone, which put Search under the clock (the Tools app found it).
//
// The list comes whole from GET /ai/conversations, so search filters it by
// title on the phone.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, Alert, Animated, Easing, FlatList, Keyboard, Modal, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput,
  useWindowDimensions, View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/lib/api";
import { groupThreads, searchThreads, sortThreads, type AiThread } from "@/lib/chatGroups";
import { makeStyles, useColors } from "@/lib/theme";
import type { Me } from "@/lib/types";
import { Icon } from "./Icon";
import { RenameDialog } from "./RenameDialog";
import { Sheet, SheetAction, useAfterClose } from "./Sheet";
import { tap } from "./ui";

/** The drawer slides in and out in 220 ms. */
export const DRAWER_MS = 220;
/** 86% of the screen, at most 340 pt. */
export const drawerWidth = (screen: number) => Math.min(Math.round(screen * 0.86), 340);

export const THREADS_KEY = ["ai-threads"];
/** The chats, one query for the screen (read as it opens, so the drawer is ready) and the drawer. */
export const threadsQuery = { queryKey: THREADS_KEY, queryFn: () => api.get<AiThread[]>("/ai/conversations") };

type Row = { type: "label"; key: string; label: string; first: boolean } | { type: "chat"; key: string; thread: AiThread };

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduce(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduce;
}

export function AiChatDrawer({ open, current, onClose, onPick, onNew, onDeleted, onError }: {
  open: boolean;
  /** The chat on screen, if any. */
  current: number | null;
  onClose: () => void;
  onPick: (id: number) => void;
  onNew: () => void;
  /** A chat was deleted (the screen leaves it if it was open). */
  onDeleted: (id: number) => void;
  onError: (message: string) => void;
}) {
  const st = useStyles();
  const { width: screen } = useWindowDimensions();
  // A folding iPhone's clock strip can be on the left (beside another app).
  const { left } = useSafeAreaInsets();
  const width = drawerWidth(screen) + left;
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(open);
  const [x] = useState(() => new Animated.Value(open ? 0 : -width));
  const native = Platform.OS !== "web";

  // In: shown at once, then slid in. Out: slid out, then gone.
  if (open && !shown) setShown(true);
  useEffect(() => {
    const anim = Animated.timing(x, { toValue: open ? 0 : -width, duration: reduce ? 0 : DRAWER_MS, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    anim.start(({ finished }) => { if (finished && !open) setShown(false); });
    return () => anim.stop();
  }, [open, width, reduce, x, native]);

  // A swipe to the left closes it, following the finger.
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_e, g) => x.setValue(Math.min(0, g.dx)),
    onPanResponderRelease: (_e, g) => {
      if (g.dx < -width / 3 || g.vx < -0.5) onClose();
      else Animated.timing(x, { toValue: 0, duration: reduce ? 0 : 160, useNativeDriver: native }).start();
    },
    onPanResponderTerminate: () => Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: native }).start(),
  }), [x, width, onClose, reduce, native]);

  const scrim = x.interpolate({ inputRange: [-width, 0], outputRange: [0, 1], extrapolate: "clamp" });
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaProvider>
        <View style={{ flex: 1 }}>
          <Animated.View style={[StyleSheet.absoluteFill, st.scrim, { opacity: scrim }]}>
            <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close chats" testID="ai-drawer-scrim" />
          </Animated.View>
          <Animated.View {...pan.panHandlers} style={[st.panel, { width, paddingLeft: left, transform: [{ translateX: x }] }]}
            accessibilityViewIsModal onAccessibilityEscape={onClose} testID="ai-chats-drawer">
            <DrawerBody current={current} onPick={onPick} onNew={onNew} onDeleted={onDeleted} onError={onError} />
          </Animated.View>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

function DrawerBody({ current, onPick, onNew, onDeleted, onError }: {
  current: number | null; onPick: (id: number) => void; onNew: () => void; onDeleted: (id: number) => void; onError: (message: string) => void;
}) {
  const colors = useColors();
  const st = useStyles();
  const qc = useQueryClient();
  const threads = useQuery(threadsQuery);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me") });
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [menuFor, setMenuFor] = useState<AiThread | null>(null);
  const [renaming, setRenaming] = useState<AiThread | null>(null);
  const search = useRef<TextInput>(null);
  // iOS shows one popup at a time: the menu's choice runs once it has gone.
  const afterMenu = useAfterClose();

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    groupThreads(searchThreads(threads.data || [], query)).forEach((g, i) => {
      out.push({ type: "label", key: `l-${g.key}`, label: g.label, first: i === 0 });
      g.threads.forEach((t) => out.push({ type: "chat", key: `c-${t.id}`, thread: t }));
    });
    return out;
  }, [threads.data, query]);

  // A change made here is shown at once, in the server's order, and put
  // back if the server refuses it; the list is read again either way.
  const change = async (id: number, edit: Partial<AiThread>, send: () => Promise<unknown>, failed: string) => {
    const before = qc.getQueryData<AiThread[]>(THREADS_KEY);
    qc.setQueryData<AiThread[]>(THREADS_KEY, (rows) => rows && sortThreads(rows.map((t) => (t.id === id ? { ...t, ...edit } : t))));
    try { await send(); } catch (e: any) {
      qc.setQueryData(THREADS_KEY, before);
      onError(e?.message || failed);
    }
    qc.invalidateQueries({ queryKey: THREADS_KEY });
  };
  const pin = (t: AiThread) => change(t.id, { pinned_at: t.pinned_at ? null : new Date().toISOString() },
    () => (t.pinned_at ? api.del(`/ai/conversations/${t.id}/pin`) : api.put(`/ai/conversations/${t.id}/pin`)),
    t.pinned_at ? "Could not unpin that chat" : "Could not pin that chat");
  // The server counts a rename as the chat being used (updated_at): it moves to Today.
  const rename = (t: AiThread, title: string) => change(t.id, { title, updated_at: new Date().toISOString() },
    () => api.patch(`/ai/conversations/${t.id}`, { title }), "Could not rename that chat");
  const remove = (t: AiThread) => {
    Alert.alert("Delete this chat?", `"${t.title}" and everything said in it go for good.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          await api.del(`/ai/conversations/${t.id}`);
          qc.setQueryData<AiThread[]>(THREADS_KEY, (rows) => rows?.filter((r) => r.id !== t.id));
          onDeleted(t.id);
        } catch (e: any) { onError(e?.message || "Could not delete that conversation"); }
        qc.invalidateQueries({ queryKey: THREADS_KEY });
      } },
    ]);
  };
  const run = (key: string, t: AiThread) => {
    Keyboard.dismiss();
    if (key === "rename") setRenaming(t);
    else if (key === "pin") pin(t);
    else if (key === "delete") remove(t);
  };
  const openMenu = (t: AiThread) => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setMenuFor(t);
  };
  const choose = (key: string) => {
    const t = menuFor;
    setMenuFor(null);
    if (t) afterMenu.then(() => run(key, t));
  };

  const cancelSearch = () => { setQuery(""); setSearching(false); search.current?.blur(); };
  const user = me.data;
  const name = user?.name || user?.email || "";

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <View style={st.top}>
        <View style={st.searchBox}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput ref={search} style={st.searchInput} value={query} onChangeText={setQuery}
            onFocus={() => setSearching(true)} onBlur={() => { if (!query) setSearching(false); }}
            placeholder="Search chats" placeholderTextColor={colors.muted} returnKeyType="search"
            accessibilityLabel="Search chats" autoCorrect={false} testID="ai-chat-search" />
        </View>
        {searching ? (
          <Pressable onPress={() => { tap(); cancelSearch(); }} style={st.cancel} accessibilityRole="button" accessibilityLabel="Cancel search">
            <Text style={st.cancelText}>Cancel</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => { tap(); onNew(); }} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="New chat" testID="ai-drawer-new-chat">
            <Icon name="compose" color={colors.text} />
          </Pressable>
        )}
      </View>

      {threads.isPending && !threads.data ? (
        <View style={st.skeleton} accessibilityLabel="Loading chats">
          {[0.82, 0.64, 0.74, 0.58, 0.7, 0.5].map((w, i) => <View key={i} style={[st.bar, { width: `${w * 100}%` }]} />)}
        </View>
      ) : threads.isError && !threads.data ? (
        <View style={st.state}>
          <Text style={st.stateText}>Couldn&apos;t load chats</Text>
          <Pressable onPress={() => { tap(); threads.refetch(); }} style={st.retry} accessibilityRole="button">
            <Text style={st.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : !rows.length ? (
        <View style={st.state}>
          <Text style={st.stateText}>{query.trim() ? `No chats match “${query.trim()}”` : "No chats yet."}</Text>
        </View>
      ) : (
        <FlatList data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}
          renderItem={({ item }) => {
            if (item.type === "label") return <Text style={[st.group, item.first && { paddingTop: 10 }]} accessibilityRole="header">{item.label}</Text>;
            const t = item.thread;
            const on = t.id === current;
            return (
              <Pressable onPress={() => { tap(); onPick(t.id); }} onLongPress={() => openMenu(t)} delayLongPress={350}
                style={({ pressed }) => [st.row, on && st.rowOn, pressed && !on && { backgroundColor: colors.strong }]}
                accessibilityRole="button" accessibilityLabel={`${t.title}${t.pinned_at ? ", pinned" : ""}`} accessibilityState={{ selected: on }}
                accessibilityActions={[{ name: "rename", label: "Rename" }, { name: "pin", label: t.pinned_at ? "Unpin" : "Pin" }, { name: "delete", label: "Delete" }]}
                onAccessibilityAction={(e) => run(e.nativeEvent.actionName, t)} testID={`ai-chat-row-${t.id}`}>
                <Text style={[st.rowText, on && st.rowTextOn]} numberOfLines={1}>{t.title}</Text>
                {on ? (
                  <Pressable onPress={() => { tap(); openMenu(t); }} hitSlop={8} style={st.more} accessibilityRole="button"
                    accessibilityLabel={`Options for ${t.title}`} testID={`ai-chat-more-${t.id}`}>
                    <Icon name="more" size={20} color={colors.muted} />
                  </Pressable>
                ) : null}
              </Pressable>
            );
          }} />
      )}

      <Pressable onPress={() => { tap(); router.navigate("/more"); }} style={({ pressed }) => [st.account, pressed && { backgroundColor: colors.strong }]}
        accessibilityRole="button" accessibilityLabel={name ? `${name}, account` : "Account"} testID="ai-drawer-account">
        <View style={st.avatar}><Text style={st.avatarText}>{(name || "?").trim().charAt(0).toUpperCase()}</Text></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.name} numberOfLines={1}>{user?.name || "Account"}</Text>
          {user?.email ? <Text style={st.email} numberOfLines={1}>{user.email}</Text> : null}
        </View>
        <Icon name="right" size={18} color={colors.muted} />
      </Pressable>

      <Sheet open={!!menuFor} title={menuFor?.title || ""} onClose={() => setMenuFor(null)} onClosed={afterMenu.closed}>
        <View style={{ paddingVertical: 6 }} testID="ai-chat-menu">
          <SheetAction icon="edit" label="Rename" onPress={() => choose("rename")} />
          <SheetAction icon={menuFor?.pinned_at ? "pinFill" : "pin"} label={menuFor?.pinned_at ? "Unpin" : "Pin"} onPress={() => choose("pin")} />
          <SheetAction icon="trash" label="Delete" danger onPress={() => choose("delete")} />
        </View>
      </Sheet>
      <RenameDialog open={!!renaming} initial={renaming?.title || ""} onCancel={() => setRenaming(null)}
        onSave={(title) => { const t = renaming; setRenaming(null); if (t && title !== t.title) rename(t, title); }} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  scrim: { backgroundColor: colors.scrimSoft },
  panel: { position: "absolute", top: 0, bottom: 0, left: 0, backgroundColor: colors.sidebar, borderRightWidth: 1, borderRightColor: colors.border },
  top: { flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 12, paddingRight: 4, paddingTop: 4, paddingBottom: 6 },
  searchBox: { flex: 1, minWidth: 0, minHeight: 40, borderRadius: 12, backgroundColor: colors.fill, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  // The field sits in its own grey box: no second focus ring around it in the browser build.
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, color: colors.text, paddingVertical: 8, ...((Platform.OS === "web" ? { outlineStyle: "none", outlineWidth: 0 } : {}) as object) },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  cancel: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  cancelText: { color: colors.primary, fontSize: 15, fontWeight: "500" },
  group: { paddingTop: 20, paddingBottom: 6, paddingHorizontal: 16, color: colors.muted, fontSize: 13, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16 },
  rowOn: { marginHorizontal: 8, paddingHorizontal: 8, borderRadius: 10, backgroundColor: colors.primarySoft },
  rowText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16 },
  rowTextOn: { fontWeight: "600" },
  more: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  skeleton: { paddingHorizontal: 16, paddingTop: 18, gap: 18 },
  bar: { height: 14, borderRadius: 7, backgroundColor: colors.strong },
  state: { paddingHorizontal: 16, paddingTop: 22, gap: 12, alignItems: "flex-start" },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  retry: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, justifyContent: "center" },
  retryText: { color: colors.text, fontSize: 14.5, fontWeight: "600" },
  account: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, paddingLeft: 16, paddingRight: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.strong, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  name: { color: colors.text, fontSize: 15, fontWeight: "600" },
  email: { color: colors.muted, fontSize: 12.5 },
}));
