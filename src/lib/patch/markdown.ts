/**
 * Patch dead links in a Markdown document by replacing them with archive URLs.
 *
 * Uses offset-based replacement in reverse order so earlier offsets are not
 * invalidated by later changes. Bytes outside replaced positions are identical
 * to the original.
 */

interface LinkSpan {
  /** Start index of the URL within the source string. */
  start: number;
  /** End index (exclusive) of the URL within the source string. */
  end: number;
  /** The URL found at this span. */
  url: string;
}

/** Matches Markdown inline links: [text](url) — captures url in group 1. */
const MD_INLINE_RE = /\[(?:[^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;

/** Matches Markdown autolinks: <url> — captures url in group 1. */
const MD_AUTOLINK_RE = /<(https?:\/\/[^>]+)>/g;

/** Matches bare http(s) URLs. */
const BARE_URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

function trimTrailing(url: string): string {
  return url.replace(/[.,;:!?)>\]]+$/, '');
}

/** Collect all link spans from a Markdown source string. */
function collectSpans(source: string): LinkSpan[] {
  const spans: LinkSpan[] = [];

  // Track which character offsets are already claimed by named-link or autolink
  // so we don't double-replace a URL that also appears as a bare URL.
  const claimed = new Set<number>();

  // 1. Markdown inline links [text](url)
  MD_INLINE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_INLINE_RE.exec(source)) !== null) {
    const url = m[1];
    const start = m.index + m[0].indexOf(url, m[0].indexOf('(') + 1);
    const end = start + url.length;
    spans.push({ start, end, url });
    for (let i = start; i < end; i++) claimed.add(i);
  }

  // 2. Autolinks <url>
  MD_AUTOLINK_RE.lastIndex = 0;
  while ((m = MD_AUTOLINK_RE.exec(source)) !== null) {
    const url = m[1];
    const start = m.index + 1; // skip '<'
    const end = start + url.length;
    if (!claimed.has(start)) {
      spans.push({ start, end, url });
      for (let i = start; i < end; i++) claimed.add(i);
    }
  }

  // 3. Bare URLs
  BARE_URL_RE.lastIndex = 0;
  while ((m = BARE_URL_RE.exec(source)) !== null) {
    const raw = m[0];
    const trimmed = trimTrailing(raw);
    const start = m.index;
    const end = start + trimmed.length;
    if (!claimed.has(start)) {
      spans.push({ start, end, url: trimmed });
      for (let i = start; i < end; i++) claimed.add(i);
    }
  }

  return spans;
}

/**
 * Replace dead links in a Markdown source string.
 *
 * @param source       Original Markdown string.
 * @param replacements Map from original URL to replacement URL.
 * @returns New string with dead links swapped; all other bytes unchanged.
 */
export function patchMarkdown(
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
