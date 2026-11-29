// Markdown cut between its top-level blocks (paragraphs, lists, tables,
// figures) into pieces of about `size` characters, so a long article can be
// drawn a piece at a time as it comes on screen. A piece is whole blocks, so
// the pieces read exactly as the whole does.
type Token = { level: number; nesting: number; map: [number, number] | null };
type Parser = { parse(src: string, env: object): Token[] };

export function markdownPieces(text: string | null | undefined, parser: Parser, size = 1500): string[] {
  const src = (text || "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const starts = parser.parse(src, {}).filter((t) => t.level === 0 && t.nesting >= 0 && t.map).map((t) => t.map![0]);
  const pieces: string[] = [];
  let from = 0;
  for (const at of starts) {
    if (at > from && lines.slice(from, at).join("\n").length >= size) {
      pieces.push(lines.slice(from, at).join("\n"));
      from = at;
    }
  }
  const rest = lines.slice(from).join("\n");
  if (rest.trim() || !pieces.length) pieces.push(rest);
  return pieces;
}
