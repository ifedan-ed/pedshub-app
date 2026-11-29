// Ask Dr Ike and hear the answer as it is written: POST
// /ai/conversations/{id}/messages/stream (pedshub-go docs/ai-mode.md
// "Streaming"), the same turn as POST …/messages, as server-sent events. The
// website's frontend/src/api/aiStream.js, for the app.
//
// React Native's fetch hands over a body only once it has all arrived, so the
// stream is read with XMLHttpRequest, whose responseText grows as the answer
// does (on iOS, Android and the web alike).
//
// onEvent(type, data) is told each event as it arrives: status (what Dr Ike
// is doing), sources (what the answer may cite so far), text (the answer so
// far, whole) and delta (more of it), figure and picture (each as it is
// ready). The promise settles as api.post would for POST …/messages: with
// the done event's body (the answer as kept), or an ApiError: the server's
// refusal before the stream, its error event after, status 0 for no
// connection. A stream that ends without either is `dropped`.
//
// It is never aborted when the person moves on: the server keeps the answer
// only if the turn runs to its end, so the thread still gets it.
import { ApiError, apiHeaders, FIGURE_LINKS, message, renewToken, replaceAccessToken, serverUrl } from "./api";

export type StreamEvent = { event: string; data: any };

/** An error for a stream that ended before the answer did. */
export class StreamDropped extends ApiError {
  dropped = true;
  constructor() {
    super(0, "The connection dropped before the answer was finished.");
  }
}

/** Server-sent events from text arriving in pieces of any size. */
export function sseReader() {
  let buffer = "";
  const parse = (block: string): StreamEvent | null => {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) return null;
    try { return { event, data: JSON.parse(data.join("\n")) }; } catch { return null; }
  };
  return {
    push(text: string, ended = false): StreamEvent[] {
      buffer += text;
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = ended ? "" : blocks.pop() ?? "";
      return blocks.map(parse).filter((e): e is StreamEvent => e !== null);
    },
  };
}

type Xhr = Pick<XMLHttpRequest, "open" | "setRequestHeader" | "send" | "getResponseHeader" | "responseText" | "status"> & {
  onprogress: ((e?: any) => void) | null; onload: ((e?: any) => void) | null; onerror: ((e?: any) => void) | null;
};

export async function askAiStream<T = any>(threadId: number, body: unknown, onEvent: (type: string, data: any) => void,
  makeXhr: () => Xhr = () => new XMLHttpRequest() as unknown as Xhr): Promise<T> {
  const once = () => attempt<T>(threadId, body, onEvent, makeXhr);
  try {
    return await once();
  } catch (e) {
    // A token that ran out: renewed once, as api.ts does, then asked again
    // (nothing was streamed: a 401 comes before the stream).
    if (e instanceof ApiError && e.status === 401 && await renewToken()) return once();
    throw e;
  }
}

function attempt<T>(threadId: number, body: unknown, onEvent: (type: string, data: any) => void, makeXhr: () => Xhr): Promise<T> {
  const url = `${serverUrl()}/api/v1/ai/conversations/${threadId}/messages/stream`;
  const sent = apiHeaders(url);
  return new Promise<T>((resolve, reject) => {
    const xhr = makeXhr();
    const events = sseReader();
    let seen = 0;
    let streaming: boolean | null = null;
    let settled = false;
    const finish = (fn: () => void) => { if (!settled) { settled = true; fn(); } };
    const handle = (e: StreamEvent) => {
      if (e.event === "done") finish(() => resolve(e.data as T));
      else if (e.event === "error") finish(() => reject(new ApiError(Number(e.data?.status) || 502, message(e.data, Number(e.data?.status) || 502))));
      else if (!settled) onEvent(e.event, e.data);
    };
    const read = (ended: boolean) => {
      if (streaming === null) streaming = (xhr.getResponseHeader("content-type") || "").startsWith("text/event-stream") && xhr.status === 200;
      if (!streaming) return;
      const text = xhr.responseText || "";
      const fresh = text.slice(seen);
      seen = text.length;
      for (const e of events.push(fresh, ended)) handle(e);
    };
    xhr.onprogress = () => read(false);
    xhr.onload = () => {
      // A renewed token, for the sign-in this went with only (as api.ts).
      const fresher = xhr.getResponseHeader("x-new-token");
      if (fresher && apiHeaders(url).Authorization === sent.Authorization) replaceAccessToken(fresher);
      read(true);
      if (settled) return;
      if (!streaming) {
        let data: any = null;
        try { data = JSON.parse(xhr.responseText || ""); } catch { data = xhr.responseText; }
        finish(() => reject(new ApiError(xhr.status, message(data, xhr.status), typeof data?.detail?.reason === "string" ? data.detail.reason : "")));
        return;
      }
      finish(() => reject(new StreamDropped()));
    };
    xhr.onerror = () => finish(() => reject(streaming ? new StreamDropped() : new ApiError(0, "No connection — check your network")));
    xhr.open("POST", url);
    for (const [k, v] of Object.entries({ ...sent, ...FIGURE_LINKS, "Content-Type": "application/json", Accept: "text/event-stream" })) xhr.setRequestHeader(k, v);
    xhr.send(JSON.stringify(body));
  });
}
