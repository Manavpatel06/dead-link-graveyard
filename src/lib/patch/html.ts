/**
 * Patch dead links in an HTML document by replacing href and src attribute
 * values with archive URLs.
 *
 * Uses offset-based replacement in reverse order so earlier offsets are not
 * invalidated by later changes. Only the URL portion between quotes is
 * replaced; the surrounding attribute name and quote characters are unchanged.
 */

interface LinkSpan {
  start: number; // start of the URL value (after the opening quote)
  end: number;   // end of the URL value (before the closing quote)
  url: string;
}

/**
 * Matches href="url" and src="url" with either double or single quotes.
 * Group 1: the URL value.
 */
const HTML_ATTR_RE =
  /(?:href|src)=(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/gi;

function collectSpans(source: string): LinkSpan[] {
  const spans: LinkSpan[] = [];
  HTML_ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HTML_ATTR_RE.exec(source)) !== null) {
    // Group 1 = double-quoted, group 2 = single-quoted
    const url = m[1] ?? m[2];
    if (!url) continue;
    // The URL starts one character after the opening quote
    const quoteIdx = m.index + m[0].indexOf(url);
    spans.push({ start: quoteIdx, end: quoteIdx + url.length, url });
  }
  return spans;
}

/**
 * Replace dead links in an HTML source string.
 *
 * @param source       Original HTML string.
 * @param replacements Map from original URL to replacement URL.
 * @returns New string with dead links swapped; all other bytes unchanged.
 */
export function patchHtml(
  source: string,
  replacements: Map<string, string>,
): string {
  if (replacements.size === 0) return source;

  const spans = collectSpans(source);

  // Filter to spans whose URL has a replacement, then sort by start desc
  const toReplace = spans
    .filter((s) => replacements.has(s.url))
    .sort((a, b) => b.start - a.start);

  let result = source;
  for (const span of toReplace) {
    const replacement = replacements.get(span.url)!;
    result =
      result.slice(0, span.start) + replacement + result.slice(span.end);
  }

  return result;
}
