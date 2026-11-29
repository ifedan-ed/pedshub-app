// Ten at a time, as the website pages its lists (frontend/src/pages/
// AnalysisSessionPage.jsx and AnalysisPage.jsx, PER_PAGE and FOCUS_PAGE_SIZE):
// a session's Study recommendations and the Analysis tab's topics. Pure
// arithmetic, kept out of the screens so it is tested on its own.

/** Rows on one page, the website's figure. */
export const PER_PAGE = 10;

/** How many pages `count` rows fill; an empty list is one (empty) page. */
export const pageCount = (count: number, perPage = PER_PAGE) => Math.max(1, Math.ceil(count / perPage));

/**
 * `page` (zero-based) brought inside the pages there are. A list can shrink
 * under a page that was valid a moment ago (another tab's rows arriving while
 * the old ones were still shown), and the last page is then the right one,
 * not an empty one.
 */
export const clampPage = (page: number, count: number, perPage = PER_PAGE) =>
  Math.min(Math.max(0, page), pageCount(count, perPage) - 1);

/** The rows on `page` (zero-based), after clamping it. */
export function pageOf<T>(rows: readonly T[], page: number, perPage = PER_PAGE): T[] {
  const at = clampPage(page, rows.length, perPage) * perPage;
  return rows.slice(at, at + perPage);
}

/** First and last row numbers on `page`, one-based, as the pager shows them. */
export function pageRange(page: number, count: number, perPage = PER_PAGE): [number, number] {
  if (!count) return [0, 0];
  const at = clampPage(page, count, perPage) * perPage;
  return [at + 1, Math.min(count, at + perPage)];
}
