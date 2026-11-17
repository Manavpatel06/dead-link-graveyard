import type { ExtractedLink, ExtractionResult, InputFormat } from '../types';

const MAX_LINKS = 200;

/** Matches bare http(s) URLs including trailing punctuation trimming. */
const BARE_URL_RE =
  /https?:\/\/[^\s<>"')\]]+/g;

/** Matches Markdown inline links: [text](url) */
const MD_INLINE_RE =
  /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;

/** Matches Markdown autolinks: <url> */
const MD_AUTOLINK_RE =
  /<(https?:\/\/[^>]+)>/g;

/** Matches HTML href="url" and src="url" attributes (double or single quotes). */
const HTML_ATTR_RE =
  /(?:href|src)=["'](https?:\/\/[^"']+)["']/gi;

function normalise(raw: string): string {
  try {
    const u = new URL(raw);
    // lowercase scheme and host
    u.protocol = u.protocol.toLowerCase();
    u.hostname = u.hostname.toLowerCase();
    // strip trailing slash from bare domains (no path)
    let result = u.toString();
    if (u.pathname === '/' && !u.search && !u.hash) {
      result = result.replace(/\/$/, '');
    }
    return result;
  } catch {
    return raw;
  }
}

function isHttp(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://');
}

/** Trim common trailing punctuation that isn't part of a URL. */
function trimTrailing(url: string): string {
  return url.replace(/[.,;:!?)>\]]+$/, '');
}

export function extractLinks(
  source: string,
  format: InputFormat,
): ExtractionResult {
  // Map from normalised URL → { text, occurrences }
  const seen = new Map<string, { text?: string; occurrences: number }>();
  const order: string[] = []; // insertion order for normalised URLs

  function add(raw: string, text?: string): void {
    const trimmed = trimTrailing(raw);
    if (!isHttp(trimmed)) return;
    const norm = normalise(trimmed);
    if (seen.has(norm)) {
      seen.get(norm)!.occurrences += 1;
    } else {
      seen.set(norm, { text, occurrences: 1 });
      order.push(norm);
    }
  }

  if (format === 'markdown') {
    // Named links first so we capture anchor text
    let m: RegExpExecArray | null;
    MD_INLINE_RE.lastIndex = 0;
    while ((m = MD_INLINE_RE.exec(source)) !== null) {
      add(m[2], m[1] || undefined);
    }
    // Autolinks
    MD_AUTOLINK_RE.lastIndex = 0;
    while ((m = MD_AUTOLINK_RE.exec(source)) !== null) {
      add(m[1]);
    }
    // Bare URLs (may overlap — deduplication handles it)
    BARE_URL_RE.lastIndex = 0;
    while ((m = BARE_URL_RE.exec(source)) !== null) {
      add(m[0]);
    }
  } else if (format === 'html') {
    let m: RegExpExecArray | null;
    HTML_ATTR_RE.lastIndex = 0;
    while ((m = HTML_ATTR_RE.exec(source)) !== null) {
      add(m[1]);
    }
    // Also pick up bare URLs in text content
    BARE_URL_RE.lastIndex = 0;
    while ((m = BARE_URL_RE.exec(source)) !== null) {
      add(m[0]);
    }
  } else {
    // 'text' or 'url'
    let m: RegExpExecArray | null;
    BARE_URL_RE.lastIndex = 0;
    while ((m = BARE_URL_RE.exec(source)) !== null) {
      add(m[0]);
    }
  }

  const capped = order.length > MAX_LINKS;
  const limited = capped ? order.slice(0, MAX_LINKS) : order;

  const links: ExtractedLink[] = limited.map((norm) => {
    const entry = seen.get(norm)!;
    return {
      url: norm,
      ...(entry.text !== undefined ? { text: entry.text } : {}),
      occurrences: entry.occurrences,
    };
  });

  return { links, capped, format };
}
