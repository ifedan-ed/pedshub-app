// Types for the two bundlers' folder listings, for the type-checker only.
//
// - Vite's import.meta.glob: the website's lab kit (frontend/src/lab/
//   cardiology/kit.ts) is checked here because the explorer imports its types;
//   the app never runs that file (lib/lab/kit.ts is the app's loader).
// - Metro's require.context, which lib/lab/kit.ts calls: Node's own require
//   type has no such method, and Metro only sees the call when it is written
//   literally as `require.context(...)`, so it cannot be cast.
interface ImportMeta {
  glob<T>(pattern: string, options?: { eager?: boolean; import?: string }): Record<string, T>;
}

interface NodeRequire {
  context(path: string, recursive?: boolean, filter?: RegExp): { keys(): string[]; (key: string): unknown };
}
