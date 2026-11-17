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
    // Initial SSRF check
    const safety = await safeFn(url);
    if (!safety.safe) {
      return { status: 'dead', url, cause: `SSRF: ${safety.reason}` };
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
