// Which address plays a video on this phone (lib/videoPlay opens it): plain
// functions, tested without a phone (tests/video-play.test.cjs).

/** What the server says of a video beside its link (internal/videos Play). */
export type Play = {
  store?: string;
  state?: string;
  progress?: number;
  original?: boolean;
  hls?: string;
  mp4?: string;
  poster?: string;
  stream?: string;
};

/** The address to open, or why there is none. `link` is the file's own signed link. */
export function videoTarget(link: string | null | undefined, play: Play | null | undefined, os: string):
  { url: string } | { problem: string } {
  if (play?.stream) return { url: play.stream };
  if (play?.hls) {
    if (os === "ios") return { url: play.hls };
    if (play.mp4) return { url: play.mp4 };
  }
  if (play?.state === "unavailable") return { problem: "This video is kept where the app can't play it from now." };
  if (play && !play.original) {
    return { problem: play.state === "failed" ? "This video couldn't be prepared for playing." : "This video is still being prepared. Try again in a few minutes." };
  }
  if (link) return { url: link };
  return { problem: "You can't open this video here." };
}

/** An address from the server ("/m/…") made whole. */
export function absolute(url: string, server: string): string {
  return /^https?:\/\//i.test(url) ? url : `${server.replace(/\/+$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}
