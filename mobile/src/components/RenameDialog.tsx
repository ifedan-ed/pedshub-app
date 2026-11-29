// Rename chat, as the Tools app asks it (ped-ai mobile
// components/chat/RenameDialog.tsx): a centred card with the name in a
// field, selected, and Cancel / Save. Save is off while the name is blank.
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { makeStyles, useColors } from "@/lib/theme";
import { KeyboardRoom } from "./KeyboardRoom";
import { tap } from "./ui";

export function RenameDialog({ open, initial, onSave, onCancel }: {
  open: boolean; initial: string; onSave: (title: string) => void; onCancel: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      {/* Mounted afresh each time it opens, so the field starts from the chat's name. */}
      {open ? <Body initial={initial} onSave={onSave} onCancel={onCancel} /> : null}
    </Modal>
  );
}

function Body({ initial, onSave, onCancel }: { initial: string; onSave: (title: string) => void; onCancel: () => void }) {
  const colors = useColors();
  const st = useStyles();
  const [name, setName] = useState(initial);
  const clean = name.trim();
  const save = () => { if (clean) onSave(clean); };
  return (
    <KeyboardRoom>
      <View style={st.center}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Cancel" importantForAccessibility="no" />
        <View style={st.card} accessibilityViewIsModal onAccessibilityEscape={onCancel} testID="rename-dialog">
          <Text style={st.title} accessibilityRole="header">Rename chat</Text>
          <TextInput style={st.input} value={name} onChangeText={setName} autoFocus selectTextOnFocus maxLength={200}
            returnKeyType="done" onSubmitEditing={save} accessibilityLabel="Chat name" placeholder="Chat name" placeholderTextColor={colors.subtle} />
          <View style={st.buttons}>
            <Pressable onPress={() => { tap(); onCancel(); }} style={({ pressed }) => [st.btn, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel="Cancel">
              <Text style={st.cancel}>Cancel</Text>
            </Pressable>
            <View style={st.rule} />
            <Pressable onPress={() => { tap(); save(); }} disabled={!clean} style={({ pressed }) => [st.btn, pressed && st.pressed]}
              accessibilityRole="button" accessibilityLabel="Save" accessibilityState={{ disabled: !clean }}>
              <Text style={[st.save, !clean && { color: colors.subtle }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardRoom>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: colors.scrimSoft },
  card: {
    width: "100%", maxWidth: 340, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingTop: 20, overflow: "hidden",
    shadowColor: colors.shadow, shadowOpacity: 0.12, shadowRadius: 30, shadowOffset: { width: 0, height: 10 }, elevation: 8,
  },
  title: { color: colors.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  input: { marginHorizontal: 16, marginTop: 14, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 16, color: colors.text, backgroundColor: colors.field },
  buttons: { flexDirection: "row", marginTop: 18, borderTopWidth: 1, borderTopColor: colors.border },
  rule: { width: 1, backgroundColor: colors.border },
  btn: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: colors.fill },
  cancel: { color: colors.text, fontSize: 16, fontWeight: "500" },
  save: { color: colors.primary, fontSize: 16, fontWeight: "700" },
}));
