// Turning a folder listing into names, apart from kit.ts so Node can test it
// (require.context exists only in Metro).

/** "./126-band.json" → "126-band". */
export function stem(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/\.json$/, "");
}

/** Each file under its stem; two files with one stem is an error, not an overwrite. */
export function byStem<T>(keys: readonly string[], load: (key: string) => T): Readonly<Record<string, T>> {
  const out: Record<string, T> = {};
  for (const key of keys) {
    const name = stem(key);
    if (name in out) throw new Error(`two kit files are called ${name}`);
    out[name] = load(key);
  }
  return Object.freeze(out);
}

/**
 * The lesions and the operations' intermediate hearts as one list, the
 * latter under `prefix` (the website's kit.ts names them steps/<stem>). A
 * name in both is an error rather than one hiding the other.
 */
export function joinNames<T>(main: Readonly<Record<string, T>>, extra: Readonly<Record<string, T>>, prefix: string): Readonly<Record<string, T>> {
  const out: Record<string, T> = { ...main };
  for (const [name, value] of Object.entries(extra)) {
    if (prefix + name in out) throw new Error(`two kit files are called ${prefix + name}`);
    out[prefix + name] = value;
  }
  return Object.freeze(out);
}
