// PedsHub's pictures: from /uploads, with the sign-in token in a header.
// Drawings (SVG) are drawn by react-native-svg, photographs by expo-image.
// The figures that are videos show as a still box, in the video's own shape:
// the app has no video player of its own. In the figure viewer the box plays
// the video in the phone's browser view (lib/videoPlay). (Figure.tsx makes
// them open the viewer.)
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { parse, SvgAst } from "react-native-svg";
import { inlineStyles } from "react-native-svg/css";

import { api, pictureHeaders, uploadUrl } from "@/lib/api";
import { fetchSvg, triedAgain } from "@/lib/svgFetch";
import { phoneSvg } from "@/lib/figure";
import { decodeText } from "@/lib/svgText";
import { clipShape, knownPictureShape, rememberPictureShape, UNKNOWN_CLIP_SHAPE } from "@/lib/pictureShape";
import { makeStyles } from "@/lib/theme";
import { openVideo } from "@/lib/videoPlay";
import { Icon } from "./Icon";

export const isVector = (path?: string | null) => /\.svg(?:[?#]|$)/i.test(path || "");
export const isMoving = (path?: string | null) => /\.(?:mp4|webm|mov|ogv|m4v)(?:[?#]|$)/i.test(path || "");

/** A picture from /uploads, as wide as the space it sits in (a card, an
 * explanation box, the article column) and as tall as its own shape. Its box
 * is that shape before the picture has loaded whenever the shape is known
 * (lib/pictureShape), so a picture drawn again — scrolled away from in a long
 * article and back — never comes back at another size. */
export function InlinePicture({ path, attemptId, maxWidth, aspect }: { path: string; attemptId?: number | null; maxWidth?: number; aspect?: number }) {
  const uri = uploadUrl(path, attemptId);
  if (!uri) return null;
  if (isMoving(path)) return <ClipBox maxWidth={maxWidth} shape={clipShape(path, aspect)} />;
  if (isVector(path)) return <AuthSvg uri={uri} path={path} maxWidth={maxWidth} />;
  return <AuthRaster key={uri} uri={uri} path={path} maxWidth={maxWidth} aspect={aspect} />;
}

// A picture's box before anything is known of its shape.
const UNKNOWN_SHAPE = 1.5;

// A picture's box is never lower than this, whether the picture is coming,
// has come or could not be had, so a strip that fails has room to say so and
// offer "Try again" without its box changing. The few pictures wider than
// that leaves (about 8:1 in a phone's column) sit in the middle of it.
const LOWEST_BOX = 44;

/** The box a picture sits in: its shape, as wide as it may be. */
const boxOf = (shape: number, maxWidth?: number) => ({ maxWidth, aspectRatio: shape, minHeight: LOWEST_BOX });

// A picture that fails is asked for again, as on the website: twice, after a
// second and after three, the second time with the sign-in renewed (the token
// a picture carries can run out while the screen is open). Only then does it
// say so, with a way to try once more.
const RETRY_DELAYS = [1000, 3000];

const renewSignIn = () => api.get("/auth/me").catch(() => {});  // renews the token if it ran out


// Lower than this, the message and "Try again" sit side by side.
const TWO_LINES = 64;

/** "Couldn't load this image", in the box the picture would have had, so
 * nothing around it moves. In the middle of the box, but never further down
 * than the top of a tall one (a growth chart taller than the screen), where it
 * is seen as soon as the box is; on one line in a strip too low for two. */
export function Unavailable({ style, onRetry }: { style: StyleProp<ViewStyle>; onRetry: () => void }) {
  const st = useStyles();
  const [low, setLow] = useState(false);
  return (
    <View style={[style, st.failed]} onLayout={(e) => setLow(e.nativeEvent.layout.height < TWO_LINES)}>
      <View style={st.failedAbove} />
      <View style={[st.failedSay, low && st.failedSayLow]}>
        <Text style={st.failedText}>Couldn’t load this image</Text>
        <Pressable onPress={onRetry} hitSlop={8} accessibilityRole="button">
          <Text style={st.retryText}>Try again</Text>
        </Pressable>
      </View>
      <View style={st.failedBelow} />
    </View>
  );
}

function AuthRaster({ uri, path, maxWidth, aspect }: { uri: string; path: string; maxWidth?: number; aspect?: number }) {
  const st = useStyles();
  const [ratio, setRatio] = useState(() => knownPictureShape(path) ?? (aspect || UNKNOWN_SHAPE));
  const [tries, setTries] = useState(0);
  const [failed, setFailed] = useState(false);
  const again = (n: number) => setTimeout(async () => {
    if (n > 1) await renewSignIn();
    setTries(n);
  }, RETRY_DELAYS[n - 1] ?? 0);
  const onError = () => {
    if (tries < RETRY_DELAYS.length) again(tries + 1);
    else setFailed(true);
  };
  if (failed) {
    return <Unavailable style={[st.picture, boxOf(ratio, maxWidth)]} onRetry={async () => { await renewSignIn(); setFailed(false); setTries((n) => n + 1); }} />;
  }
  return (
    <Image
      source={{ uri: triedAgain(uri, tries), headers: pictureHeaders(uri) }}
      style={[st.picture, boxOf(ratio, maxWidth)]}
      contentFit="contain"
      onLoad={(e) => {
        if (!e.source?.width || !e.source?.height) return;
        rememberPictureShape(path, e.source.width, e.source.height);
        setRatio(e.source.width / e.source.height);
      }}
      onError={onError}
      accessibilityLabel="Illustration"
    />
  );
}

// An SVG's text, kept for the session: figures repeat between a question,
// its review, the article they come from and the viewer.
const svgCache = new Map<string, string>();

export function svgRatio(xml: string | null): number {
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(xml || "");
  if (box && +box[2] > 0) return +box[1] / +box[2];
  const w = /<svg[^>]*\swidth\s*=\s*["']([\d.]+)/.exec(xml || "");
  const h = /<svg[^>]*\sheight\s*=\s*["']([\d.]+)/.exec(xml || "");
  return w && h && +h[1] > 0 ? +w[1] / +h[1] : 1.5;
}

/** A drawing's SVG, fetched once (lib/svgFetch) and made drawable on the
 * phone (lib/figure); an empty address asks for nothing. Every drawing in the
 * app is loaded through this: an article's, a question's, a flashcard's
 * (occlusion too), a search result's, the viewer's and its strip's, AI
 * Mode's. One that fails is asked for again as a photograph is
 * (RETRY_DELAYS, the sign-in renewed for the last) before `failed`; `retry`
 * asks once more. */
export function useSvg(uri: string): { drawn: string | null; ratio: number; failed: boolean; retry: () => void } {
  // Tries are counted for the address they were made for: another drawing
  // starts again at the first.
  const [count, setCount] = useState<{ uri: string; n: number }>({ uri, n: 0 });
  const tries = count.uri === uri ? count.n : 0;
  const ask = (n: number) => setCount({ uri, n });
  // What arrived is kept with the address it came from, so a component asked
  // for another drawing never shows the last one meanwhile; a failure with
  // the try it ended, so asking again is waiting again.
  const [got, setGot] = useState<{ uri: string; xml: string } | null>(null);
  const [failedTry, setFailedTry] = useState<string | null>(null);
  const attempt = `${tries} ${uri}`;
  useEffect(() => {
    if (!uri || svgCache.has(uri)) return;
    let live = true;
    fetchSvg(uri, tries)
      .then((text) => { svgCache.set(uri, text); if (live) setGot({ uri, xml: text }); })
      .catch(() => { if (live) setFailedTry(attempt); });
    return () => { live = false; };
  }, [uri, tries, attempt]);
  const xml = uri ? svgCache.get(uri) ?? (got?.uri === uri ? got.xml : null) : null;
  const ratio = useMemo(() => svgRatio(xml), [xml]);
  const drawn = useMemo(() => (xml ? phoneSvg(xml) : null), [xml]);
  const failedNow = !xml && failedTry === attempt;
  const retrying = failedNow && tries < RETRY_DELAYS.length;
  useEffect(() => {
    if (!retrying) return;
    const next = tries + 1;
    const wait = setTimeout(async () => {
      if (next > 1) await renewSignIn();
      setCount({ uri, n: next });
    }, RETRY_DELAYS[tries]);
    return () => clearTimeout(wait);
  }, [retrying, tries, uri]);
  return { drawn, ratio, failed: failedNow && !retrying, retry: async () => { await renewSignIn(); ask(tries + 1); } };
}

/** A drawing's tree, read once per drawing: a few figures are coloured by a
 * <style> block, which inlineStyles (what SvgCss uses) moves onto the
 * elements, and every text's escapes are undone (lib/svgText: the parser
 * leaves "&amp;" as it is written). A drawing the parser refuses is null,
 * and nothing is drawn, as SvgXml did. */
export function svgTree(drawn: string) {
  try {
    const styled = /<style[\s>]/.test(drawn);
    return parse(drawn, (ast) => decodeText(styled ? inlineStyles(ast) : ast));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** A drawing at a given size (or filling its box). */
export function SvgPicture({ drawn, width = "100%", height = "100%" }: { drawn: string; width?: number | string; height?: number | string }) {
  const ast = useMemo(() => svgTree(drawn), [drawn]);
  return <SvgAst ast={ast} override={{ width, height }} />;
}

function AuthSvg({ uri, path, maxWidth }: { uri: string; path: string; maxWidth?: number }) {
  const st = useStyles();
  const { drawn, ratio, failed, retry } = useSvg(uri);
  // Until the drawing has come, and if it cannot be had, the shape known for
  // it (lib/pictureShape): the box is the same size coming, come or failed.
  const box = [st.picture, boxOf(drawn ? ratio : knownPictureShape(path) ?? UNKNOWN_SHAPE, maxWidth)];
  if (failed) return <Unavailable style={box} onRetry={retry} />;
  return (
    <View style={[box, st.svgBox]} accessibilityRole="image" accessibilityLabel="Illustration">
      {drawn ? <SvgPicture drawn={drawn} /> : null}
    </View>
  );
}

/** A video: a box of the size given (the viewer fits it), or as wide as
 * there is room for and the clip's `shape` (lib/pictureShape's clipShape:
 * its stored size, 16:9 when none was sent). Given its `path` (the viewer
 * does), pressing it plays the video in the phone's browser view
 * (lib/videoPlay); without, it is only the box (in a page, where pressing a
 * figure opens the viewer). */
export function ClipBox({ maxWidth, width, height, shape, path, attemptId }: {
  maxWidth?: number; width?: number; height?: number; shape?: number; path?: string; attemptId?: number | null;
}) {
  const st = useStyles();
  const sized = width && height ? { width, height } : { width: "100%" as const, maxWidth, aspectRatio: shape || UNKNOWN_CLIP_SHAPE };
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState("");
  const box = [st.picture, st.video, sized, { alignItems: "center" as const, justifyContent: "center" as const }];
  if (!path) {
    return (
      <View style={box} accessibilityRole="image" accessibilityLabel="Video">
        <Icon name="play" size={34} color="#e2e8f0" />
      </View>
    );
  }
  const play = async () => {
    if (opening) return;
    setOpening(true);
    setProblem((await openVideo(path, attemptId)) || "");
    setOpening(false);
  };
  return (
    <Pressable style={box} onPress={play} accessibilityRole="button" accessibilityLabel="Play the video">
      <Icon name="play" size={34} color={opening ? "#64748b" : "#e2e8f0"} />
      {problem ? <Text style={st.clipProblem}>{problem}</Text> : null}
    </Pressable>
  );
}

/** A square of a picture for the viewer's strip: the server's small copy of
 * a photograph, the drawing itself, or a play mark for a clip. */
export function Thumb({ path, attemptId, size }: { path: string; attemptId?: number | null; size: number }) {
  const st = useStyles();
  if (isMoving(path)) {
    return <View style={[st.thumbBox, { width: size, height: size }]}><Icon name="play" size={20} color="#e2e8f0" /></View>;
  }
  if (isVector(path)) return <ThumbSvg uri={uploadUrl(path, attemptId) || ""} size={size} />;
  const uri = uploadUrl(path, attemptId, 256);
  return (
    <Image source={{ uri, headers: pictureHeaders(uri) }} style={{ width: size, height: size }} contentFit="cover"
      recyclingKey={path} accessibilityIgnoresInvertColors />
  );
}

function ThumbSvg({ uri, size }: { uri: string; size: number }) {
  const st = useStyles();
  const { drawn } = useSvg(uri);
  return <View style={[st.svgBox, { width: size, height: size }]}>{drawn ? <SvgPicture drawn={drawn} /> : null}</View>;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  picture: { width: "100%", borderRadius: 10, backgroundColor: colors.fill, marginVertical: 8, overflow: "hidden" },
  // A drawing is made on white (as on the website), so it stays on white in dark.
  svgBox: { backgroundColor: "#fff" },
  // A clip's box, its words and its play mark are dark in both themes, as a video is.
  video: { backgroundColor: "#0b1220" },
  clipProblem: { color: "#e2e8f0", fontSize: 14, marginTop: 10, paddingHorizontal: 16, textAlign: "center" },
  thumbBox: { backgroundColor: "#1e293b", alignItems: "center", justifyContent: "center" },
  failed: { alignItems: "center", paddingHorizontal: 12, paddingVertical: 8 },
  // The room above the message: half what is left, at most this.
  failedAbove: { flexGrow: 1, flexShrink: 1, maxHeight: 112 },
  failedBelow: { flexGrow: 1, flexShrink: 1 },
  failedSay: { alignItems: "center", gap: 6 },
  failedSayLow: { flexDirection: "row", gap: 14 },
  failedText: { color: colors.muted, fontSize: 14 },
  retryText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
}));
