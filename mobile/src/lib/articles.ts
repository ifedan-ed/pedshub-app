// Opening an article by its id or by the slug a link names, the website's
// way (ArticlePage with resolveArticleId): a slug, current or an old one, is
// first resolved to the article's id, then the article is loaded by that id.
// The slug lookup answers with the id and title only, never the article.
import { api } from "./api";
import type { Article } from "./types";

export const articleIdPath = (slug: string) => `/articles/by-slug/${encodeURIComponent(slug)}`;

export async function loadArticle(ref: string): Promise<Article> {
  const id = /^\d+$/.test(ref) ? ref : String((await api.get<{ id: number }>(articleIdPath(ref))).id);
  return api.get<Article>(`/articles/${id}`);
}
