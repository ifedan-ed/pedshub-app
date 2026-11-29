// Library pictures Dr Ike showed with an answer (pedshub-go internal/aimode,
// show_picture): sent with each AI message as `pictures`, each a stored file
// of an article that still shows it, with its title, caption and the article
// (and section) it comes from. The app shows them as the article does
// (components/Picture InlinePicture, from /uploads with the sign-in token).

/** A picture as the API sends it (aimode.Picture). */
export type AiPicture = {
  id?: number;
  path?: string;
  title?: string | null;
  caption?: string | null;
  article_id?: number;
  article_slug?: string;
  article_title?: string;
  section_id?: string | null;
};

/** What the app shows of one picture. */
export type ShownPicture = {
  key: string;
  path: string;
  title: string;
  caption: string;
  articleId: number;
  articleTitle: string;
  sectionId: string | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The pictures of a message that can be shown: those with a stored file
 * and an article, in the order shown (the server keeps at most two). A
 * message from before pictures, or anything that is not a list, has none. */
export function shownPictures(raw: unknown): ShownPicture[] {
  if (!Array.isArray(raw)) return [];
  const out: ShownPicture[] = [];
  raw.forEach((p: AiPicture | null, i) => {
    if (!p || typeof p !== "object") return;
    const path = text(p.path);
    const articleId = typeof p.article_id === "number" && p.article_id > 0 ? p.article_id : 0;
    if (!path || /^(https?:)?\/\//i.test(path) || !articleId) return;
    out.push({
      key: `${p.id ?? i}-${articleId}`,
      path,
      title: text(p.title),
      caption: text(p.caption),
      articleId,
      articleTitle: text(p.article_title) || "the article",
      sectionId: text(p.section_id) || null,
    });
  });
  return out;
}
