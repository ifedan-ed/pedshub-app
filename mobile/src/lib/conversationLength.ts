// What to say about a chat's length: the website's (frontend/src/utils/
// conversationLength.js), for the app. The server sends the whole chat to Dr
// Ike with each question and holds it to one budget (CONVERSATION_MAX_CHARS,
// sent with every chat as `conversation`). From 90 % the screen warns; over
// it, asking stops: a new chat is offered when what is already said is over,
// and a shorter question when only the question takes it over. Nothing is
// ever cut or summarised. tests/parity.test.cjs holds the two to the same
// answers.

export type Notice = { level: "near" | "draft" | "over"; text: string } | null;
export type Length = { used: number; limit: number; near?: boolean; over?: boolean };

export function lengthNotice({ used, draft = 0, limit, warnShare = 0.9, what = "conversation", kept = "" }: {
  used: number; draft?: number; limit?: number | null; warnShare?: number | null; what?: string; kept?: string;
}): Notice {
  const cap = Number(limit);
  const said = Number(used) || 0;
  const writing = Number(draft) || 0;
  const size = said + writing;
  if (!Number.isFinite(cap) || cap <= 0) return null;
  const fmt = (n: number) => n.toLocaleString("en-US");
  const counts = `${fmt(size)} of ${fmt(cap)} characters`;
  const after = kept ? ` ${kept}` : "";
  if (said > cap) {
    return {
      level: "over",
      text: `This ${what} is over its length limit (${fmt(said)} of ${fmt(cap)} characters), so it can't be sent. `
        + `Nothing was cut or sent. Start a new ${what} to carry on.${after}`,
    };
  }
  if (size > cap) {
    const excess = size - cap;
    return {
      level: "draft",
      text: `Your message is ${fmt(excess)} character${excess === 1 ? "" : "s"} too long for this ${what} `
        + `(${counts} with it). Shorten it to send it. Nothing was cut or sent.`,
    };
  }
  if (size >= cap * (Number(warnShare) || 0.9)) {
    return {
      level: "near",
      text: `This ${what} is close to its length limit (${counts}). Nothing is cut or `
        + `summarised; when it is full, start a new ${what}.${after}`,
    };
  }
  return null;
}

/** Characters of conversation text, as the server counts them. */
export function conversationSize(messages: { content?: string | null }[], draft = ""): number {
  return (messages || []).reduce((total, m) => total + String(m?.content || "").length, 0)
    + String(draft || "").trim().length;
}
