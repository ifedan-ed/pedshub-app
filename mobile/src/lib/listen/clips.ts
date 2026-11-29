// Listen's clips on the phone: lib/listen/clipStore over the real file
// system, `<cache>/listen/<key>.<ext>` (expo-file-system). The cap, the
// wipe at sign-out and the one 401 retry are described there and in
// docs/limits.md ("App"). The web build fetches into memory instead
// (clips.web.ts).
import { Directory, File, Paths } from "expo-file-system";

import { apiHeaders, renewToken, serverUrl } from "../api";
import { createClipStore, type ClipFs } from "./clipStore";

const folder = () => new Directory(Paths.cache, "listen");
const file = (name: string) => new File(folder(), name);

const fs: ClipFs = {
  ensureDir: () => {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  },
  exists: (name) => file(name).exists,
  uri: (name) => file(name).uri,
  download: async (url, name, headers) => {
    await File.downloadFileAsync(url, file(name), { headers, idempotent: true });
  },
  move: (from, to) => file(from).moveSync(file(to), { overwrite: true }),
  remove: (name) => {
    const f = file(name);
    if (f.exists) f.delete();
  },
  list: () => folder().list()
    .filter((entry): entry is File => entry instanceof File)
    .map((f) => ({ name: f.name, size: f.size || 0, modified: f.modificationTime || 0 })),
  removeAll: () => {
    const dir = folder();
    if (dir.exists) dir.delete();
  },
};

const store = createClipStore({ fs, server: serverUrl, headers: apiHeaders, renew: renewToken });

export const { clipFile, forgetClip, pruneClips, wipeClips } = store;

/** The web build lets its object URLs go here; files need nothing. */
export function releaseClips() {}
