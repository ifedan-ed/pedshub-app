// How every drawing (SVG) in the app is fetched: an article's figures, a
// question's or an explanation's, a flashcard's (its picture, its image
// occlusion), a search result's, the figure viewer's and its strip, and the
// pictures in AI Mode's answers. All of them come here through
// components/Picture's useSvg, so a drawing loads, is asked for again and
// fails the same way wherever it is shown. (Photographs go to expo-image, with
// the same address and headers.)
//
// No React Native here, so the tests run it as it is.
import { pictureHeaders } from "./api";

/** A picture's address for its nth try, past any copy of a failed one. */
export const triedAgain = (uri: string, tries: number) => (tries ? `${uri}${uri.includes("?") ? "&" : "?"}_retry=${tries}` : uri);

/** Why a drawing could not be had: the server's status (0: no answer). */
export class SvgFetchError extends Error {
  constructor(public status: number) {
    super(status ? `Drawing: ${status}` : "Drawing: no answer");
  }
}

/** A drawing's text, from its address (lib/api uploadUrl), on its nth try:
 * with the sign-in token when it is this server's own (/uploads). Rejects
 * with SvgFetchError when it can't be had. */
export async function fetchSvg(uri: string, tries = 0): Promise<string> {
  let res: Response;
  try {
    res = await fetch(triedAgain(uri, tries), { headers: pictureHeaders(uri) });
  } catch {
    throw new SvgFetchError(0);
  }
  if (!res.ok) throw new SvgFetchError(res.status);
  const text = await res.text();
  // An answer with no drawing in it (an empty body, a proxy's page) is a
  // failure too, not a blank picture.
  if (!/<svg[\s/>]/i.test(text || "")) throw new SvgFetchError(res.status);
  return text;
}
