// Words a reader may select part of: the phone's own long press, the
// selection handles, and the system menu (Copy, Look Up, Translate, Share).
//
// Why this exists (the owner, 2026-12-04: he "can't copy well" in the app): on
// the iPhone, React Native's Text is drawn like a UILabel. `selectable` there
// only offers Copy of the whole block on a long press, with no handles, so
// part of an explanation could never be chosen. Here a selectable block on
// the iPhone is a UITextView instead (@bsky.app/react-native-uitextview, the
// Bluesky app's own text view for the same problem, as the Soloclef app
// uses it), which keeps React Native's layout, nested styled runs and taps
// on nested runs (links, citation marks, Listen's tap-to-read), and adds
// real selection.
//
// Android and the browser build keep React Native's Text: a selectable
// TextView on Android already has handles and partial selection, and the
// browser selects text natively.
//
// The rules for a caller:
// - The block is `<ReadingText selectable>`; every run nested in it (bold, a
//   link, a key point, a search's mark, Listen's lit word) is a
//   `<ReadingText>` too. A react-native Text nested inside would become a
//   box in the line on the iPhone, which can't be selected, doesn't wrap with
//   the words and can't be tapped (the text view lies over it).
// - Anything tappable in the line is a run with `onPress`, never a
//   Pressable: a view in the line can't be tapped inside the text view
//   (components/AiCite's chip draws itself as a run there).
// - The block is the unit of selection: a selection can't run from one
//   paragraph into the next (each is its own text view). The whole text of
//   a long answer or explanation is the Copy button's (components/CopyText).
// - Labels, buttons and list rows never use `selectable`: a long press there
//   is a press, and a text view would take the touch from its button.
import { UITextView } from "@bsky.app/react-native-uitextview";
import { createContext, useContext } from "react";
import { Platform, Text as RNText, type TextProps } from "react-native";

import { readingRole } from "@/lib/reading";

/** True inside a selectable block's text view on the iPhone, where a view in the line can't be tapped. */
const InBlock = createContext(false);

/** Whether this is drawn inside a selectable block's text view on the iPhone. */
export function useInReadingBlock(): boolean {
  return useContext(InBlock);
}

/** React Native's Text, with real partial selection on the iPhone when `selectable`. */
export function ReadingText(props: TextProps) {
  const inside = useContext(InBlock);
  const role = readingRole(Platform.OS, inside, props.selectable);
  // Android and the browser: React Native's Text selects on its own. A run
  // there inherits `selectable` from its block, as nested Text always has.
  if (role === "plain") return <RNText {...props} />;
  // A run of a block: one styled stretch of the block's text view.
  if (role === "run") return <UITextView {...props} />;
  return (
    <InBlock.Provider value>
      <UITextView uiTextView {...props} />
    </InBlock.Provider>
  );
}
