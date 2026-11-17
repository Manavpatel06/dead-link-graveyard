import type { ClassifiedLink } from '../types';
import { isSafeUrl } from './ssrf';

export interface ClassifyOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  /** Injectable fetch; defaults to global fetch. */
  fetchFn?: typeof fetch;
  /** Injectable isSafeUrl; defaults to real implementation. */
  safeFn?: typeof isSafeUrl;
}

type FetchFn = typeof fetch;

const DEFAULT_TIMEOUT = 10_000;
const DEFAULT_MAX_REDIRECTS = 5;

/** HTTP status text helper for well-known codes. */
function statusText(code: number): string {
  const map: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    410: 'Gone',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return map[code] ?? `HTTP ${code}`;
}

async function headOrGet(
  url: string,
  signal: AbortSignal,
  fetchFn: FetchFn,
): Promise<Response> {
  const res = await fetchFn(url, {
    method: 'HEAD',
    redirect: 'manual',
    signal,
  });
  if (res.status === 405) {
    return fetchFn(url, {
      method: 'GET',
      redirect: 'manual',
      signal,
    });
  }
  return res;
}

/**
 * Extract the registrable domain (eTLD+1) from a hostname.
 * Uses a simple two-label heuristic: last two labels of the hostname, e.g.
 * "www.geocities.com" → "geocities.com".
 * This is intentionally conservative — it only catches the common case of
 * a redirect to a completely different second-level domain.
 */
function registrableDomain(hostname: string): string {
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  return parts.slice(-2).join('.');
}

/**
 * Returns true when a redirect from `originalUrl` to `targetUrl` looks like
 * a "soft-dead" redirect — the kind where a stale link on a vanished domain
 * bounces to an unrelated home page rather than actually serving the resource.
 *
 * Rules:
 * - The original URL must have a non-trivial path (more than just "/" or "").
 * - The target URL must have a root or near-root path (at most one meaningful
 *   path segment, no query string).
 * - The registrable domains must differ.
 * - Same-site redirects (http→https, www changes, trailing slash, path changes
 *   on the same domain) are NOT considered soft-dead.
 */
function isSoftDeadRedirect(originalUrl: string, targetUrl: string): boolean {
  let orig: URL;
  let target: URL;
  try {
    orig = new URL(originalUrl);
    target = new URL(targetUrl);
  } catch {
    return false;
  }

  const origDomain = registrableDomain(orig.hostname);
  const targetDomain = registrableDomain(target.hostname);

  // Same domain: not soft-dead (covers http→https, www→apex, etc.)
  if (origDomain === targetDomain) return false;

  // Original must have a meaningful path (not just "/")
  const origPath = orig.pathname.replace(/\/+$/, '');
  if (origPath === '' || origPath === '/') return false;

  // Target must be at root or near-root: pathname is "/" or empty, or a single
  // segment like "/home" (no deeper nesting), and no query string.
  const targetPath = target.pathname.replace(/\/+$/, '');
  const targetSegments = targetPath.split('/').filter(Boolean);
  if (targetSegments.length > 1) return false;
  if (target.search) return false;

  return true;
}

export async function classifyLink(
  url: string,
  options: ClassifyOptions = {},
): Promise<ClassifiedLink> {
  const {
    timeoutMs = DEFAULT_TIMEOUT,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    fetchFn = fetch,
    safeFn = isSafeUrl,
  } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Initial SSRF check — SSRF-blocked links are skipped, not dead
    const safety = await safeFn(url);
    if (!safety.safe) {
      return {
        status: 'skipped',
        url,
        reason: 'Private or local address, not checked',
      };
    }

    let currentUrl = url;
    let redirectCount = 0;

    while (true) {
      let res: Response;
      try {
        res = await headOrGet(currentUrl, controller.signal, fetchFn);
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          return { status: 'timeout', url };
        }
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || controller.signal.aborted);
        if (isAbort) {
          return { status: 'timeout', url };
        }
        const msg = err instanceof Error ? err.message : String(err);
        const issDns =
          msg.includes('ENOTFOUND') ||
          msg.includes('EAI_AGAIN') ||
          msg.includes('getaddrinfo');
        return {
          status: 'dead',
          url,
          cause: issDns ? 'DNS failure' : `Connection error: ${msg}`,
        };
      }

      const status = res.status;

      // 2xx — alive
      if (status >= 200 && status < 300) {
        if (currentUrl !== url) {
          // Check for soft-dead redirect: redirect to unrelated home page
          if (isSoftDeadRedirect(url, currentUrl)) {
            return {
              status: 'dead',
              url,
              cause: 'Redirects to an unrelated home page',
            };
          }
          return { status: 'redirected', url, finalUrl: currentUrl };
        }
        return { status: 'alive', url };
      }

      // 3xx — follow redirect
      if (status >= 300 && status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          return { status: 'dead', url, cause: `${status} with no Location header` };
        }

        // Resolve relative Location
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return { status: 'dead', url, cause: `Invalid redirect location: ${location}` };
        }

        // Check if redirect target is safe
        const redirectSafety = await safeFn(nextUrl);
        if (!redirectSafety.safe) {
          return { status: 'dead', url, cause: `SSRF on redirect: ${redirectSafety.reason}` };
        }

        redirectCount += 1;
        if (redirectCount > maxRedirects) {
          // Record as redirected with the final URL we have
          return { status: 'redirected', url, finalUrl: nextUrl };
        }

        currentUrl = nextUrl;
        continue;
      }

      // 4xx/5xx — dead
      return {
        status: 'dead',
        url,
        cause: `${status} ${statusText(status)}`,
      };
    }
  } finally {
    clearTimeout(timer);
  }
}
