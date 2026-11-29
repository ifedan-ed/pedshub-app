// Playing a video (pedshub-go docs/videos.md "The app"). The app has no
// video player of its own: no installed native module plays video (no
// expo-video, expo-av, react-native-video or WebView in the build), and one
// can only come with a new build, not an update. So a video opens in the
// phone's own browser view (expo-web-browser, installed), which plays it:
//
//   iPhone   the HLS master playlist (Safari plays HLS itself, choosing the
//            size the connection allows), else the MP4, else the file
//   Android  the MP4 (a browser tab does not play an HLS playlist opened by
//            itself), else the file
//   Stream   Stream's player page, on both
//
// The addresses come from POST /media-links, signed for this person as every
// picture is (the server decides who may see it), and lapse after a while,
// so they are asked for at the moment the video is opened.
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";

import { api, bareUploadPath, serverUrl } from "./api";
import { absolute, videoTarget, type Play } from "./videoTarget";

type Links = { links?: (string | null)[]; expires?: number | null; videos?: (Play | null)[] };

/** Opens the video at `path` in the phone's browser view; resolves to a
 * problem to show, or null once it has opened. */
export async function openVideo(path: string, attemptId?: number | null): Promise<string | null> {
  let got: Links;
  try {
    got = await api.post<Links>("/media-links", { items: [{ path: bareUploadPath(path), attempt_id: attemptId ?? undefined }] });
  } catch {
    return "Couldn't reach PedsHub — try again shortly";
  }
  const target = videoTarget(got.links?.[0], got.videos?.[0], Platform.OS);
  if ("problem" in target) return target.problem;
  await WebBrowser.openBrowserAsync(absolute(target.url, serverUrl()), { dismissButtonStyle: "close" });
  return null;
}
