// The one markdown-it the app draws PedsHub's text with: the website's
// Markdown, with its key points (`==…==`) as highlights (lib/highlights).
// Kept apart from components/Markdown.tsx (which imports react-native) so
// what reads the text without drawing it — the pieces an article is cut into
// (lib/markdownPieces) and Listen's read-along (lib/listen/pageText) — parses
// it exactly as the screen does, in the app and under plain Node alike.
import { createMarkdownIt } from "@ronradtke/react-native-markdown-display/dist/lib/view/createMarkdownIt";

import { keyPointsPlugin } from "./highlights";

export const markdownParser = createMarkdownIt({ plugins: [keyPointsPlugin] });
