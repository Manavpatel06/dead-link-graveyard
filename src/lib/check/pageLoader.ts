import { isSafeUrl } from './ssrf';
import { USER_AGENT } from '../archive/availability';

/** Maximum bytes to read from a fetched page. */
const PAGE_SIZE_CAP = 2 * 1024 * 1024; // 2 MB

export type PageLoadResult =
  | { ok: true; body: string; contentType: string }
  | { ok: false; reason: string };

type FetchFn = typeof fetch;
type SafeFn = typeof isSafeUrl;

/**
 * Fetch a page URL through the SSRF-safe path with a response size cap.
 *
 * @param url      The page URL to fetch.
 * @param fetchFn  Injectable fetch (defaults to global fetch).
 * @param safeFn   Injectable SSRF checker (defaults to real isSafeUrl).
 */
export async function loadPage(
  url: string,
  fetchFn: FetchFn = fetch,
  safeFn: SafeFn = isSafeUrl,
): Promise<PageLoadResult> {
  const safety = await safeFn(url);
  if (!safety.safe) {
    return { ok: false, reason: `SSRF: ${safety.reason}` };
  }

  let res: Response;
  try {
    res = await fetchFn(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      redirect: 'follow',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `Fetch error: ${msg}` };
  }

  if (!res.ok) {
    return { ok: false, reason: `HTTP ${res.status}` };
  }

  const contentType = res.headers.get('content-type') ?? '';

  // Read up to PAGE_SIZE_CAP bytes; do not buffer entire body
  const reader = res.body?.getReader();
  if (!reader) {
    return { ok: false, reason: 'No response body' };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = PAGE_SIZE_CAP - totalBytes;
        if (value.byteLength <= remaining) {
          chunks.push(value);
          totalBytes += value.byteLength;
        } else {
          chunks.push(value.slice(0, remaining));
          totalBytes += remaining;
          break;
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {/* ignore */});
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const body = new TextDecoder().decode(combined);
  return { ok: true, body, contentType };
}
