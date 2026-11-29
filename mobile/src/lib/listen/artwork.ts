// The lock screen's artwork for Listen on iPhone: the app's own icon, as a
// file the native player can open (expo-asset copies a bundled picture to
// one). Android draws its launcher icon natively instead
// (modules/listen-audio ListenPlayback.kt), because there expo-asset's
// address for a picture in the app's own bundle is a resource name
// ("assets_icon") that Media3 cannot open.
//
// Read when an article screen opens (loadArtwork), so it is there by the
// time Listen starts: the start waits for it at most ARTWORK_WAIT_MS. One
// that comes later still shows, from the next clip on (the engine hands it
// over with each lock-screen update).
import { Platform } from "react-native";
import { Asset } from "expo-asset";

/** The longest Listen's start waits for the icon to be read (iPhone). */
export const ARTWORK_WAIT_MS = 1000;

let uri: string | null = null;
let loading: Promise<string | null> | null = null;

/** Starts reading the icon, once; the file's address when it is there, null where there is none. */
export function loadArtwork(): Promise<string | null> {
  if (Platform.OS !== "ios") return Promise.resolve(null);
  if (!loading) {
    loading = Asset.fromModule(require("../../../assets/icon.png")).downloadAsync()
      .then((asset) => { uri = asset.localUri || null; return uri; })
      .catch(() => null);
  }
  return loading;
}

/** The icon's file now, or null (not read yet, or never). */
export function artworkUri(): string | null {
  loadArtwork();
  return uri;
}

/** Waits for the icon, but never longer than ARTWORK_WAIT_MS. */
export function artworkReady(): Promise<void> {
  return Promise.race([
    loadArtwork().then(() => undefined),
    new Promise<void>((done) => { setTimeout(done, ARTWORK_WAIT_MS); }),
  ]);
}
