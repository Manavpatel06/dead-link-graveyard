import { describe, it, expect, vi } from 'vitest';
import { classifyLink } from '@/lib/check/classify';
import type { SafetyResult } from '@/lib/check/ssrf';

type SafeFn = (url: string) => Promise<SafetyResult>;

const SAFE: SafeFn = async () => ({ safe: true });
const UNSAFE: SafeFn = async () => ({ safe: false, reason: 'private address' });

/** Build a minimal Response-like object */
function makeResponse(
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response(null, {
    status,
    headers,
  });
}

/** A fetch that returns the given response */
function fetchReturning(res: Response): typeof fetch {
  return vi.fn().mockResolvedValue(res) as unknown as typeof fetch;
}

/** A fetch that throws an error */
function fetchThrowing(err: Error): typeof fetch {
  return vi.fn().mockRejectedValue(err) as unknown as typeof fetch;
}

describe('classifyLink – basic statuses', () => {
  it('200 → alive', async () => {
    const r = await classifyLink('https://example.com', {
      fetchFn: fetchReturning(makeResponse(200)),
      safeFn: SAFE,
    });
    expect(r.status).toBe('alive');
    expect(r.url).toBe('https://example.com');
  });

  it('404 → dead with cause "404 Not Found"', async () => {
    const r = await classifyLink('https://gone.example.com', {
      fetchFn: fetchReturning(makeResponse(404)),
      safeFn: SAFE,
    });
    expect(r.status).toBe('dead');
    if (r.status === 'dead') {
      expect(r.cause).toBe('404 Not Found');
    }
  });

  it('410 → dead', async () => {
    const r = await classifyLink('https://gone.example.com', {
      fetchFn: fetchReturning(makeResponse(410)),
      safeFn: SAFE,
    });
    expect(r.status).toBe('dead');
  });

  it('500 → dead', async () => {
    const r = await classifyLink('https://broken.example.com', {
      fetchFn: fetchReturning(makeResponse(500)),
      safeFn: SAFE,
    });
    expect(r.status).toBe('dead');
  });
});

describe('classifyLink – redirects', () => {
  it('301 chain leading to 200 → redirected', async () => {
    let calls = 0;
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      calls++;
      void calls; // used for counting redirect hops
      if (url === 'https://old.example.com') {
        return makeResponse(301, { location: 'https://new.example.com' });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('https://old.example.com', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('redirected');
    if (r.status === 'redirected') {
      expect(r.finalUrl).toBe('https://new.example.com/');
    }
  });

  it('redirect chain exceeding maxRedirects → redirected with final url', async () => {
    // Always redirects to the next URL
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      const n = parseInt(url.replace('https://redirect', '').replace('.example.com', ''));
      return makeResponse(301, { location: `https://redirect${n + 1}.example.com` });
    }) as unknown as typeof fetch;

    const r = await classifyLink('https://redirect0.example.com', {
      fetchFn,
      safeFn: SAFE,
      maxRedirects: 5,
    });
    expect(r.status).toBe('redirected');
  });

  it('SSRF rejection on redirect target → dead', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      makeResponse(301, { location: 'http://10.0.0.1' }),
    ) as unknown as typeof fetch;

    const ssrfOnInternal: SafeFn = async (url: string) => {
      if (url.includes('10.0.0.1')) return { safe: false, reason: 'private address' };
      return { safe: true };
    };

    const r = await classifyLink('https://redirects-internally.example.com', {
      fetchFn,
      safeFn: ssrfOnInternal,
    });
    expect(r.status).toBe('dead');
    if (r.status === 'dead') {
      expect(r.cause).toMatch(/SSRF/i);
    }
  });
});

describe('classifyLink – network errors', () => {
  it('DNS error → dead with cause "DNS failure"', async () => {
    const dnsErr = Object.assign(new Error('getaddrinfo ENOTFOUND gone.example.com'), {
      code: 'ENOTFOUND',
    });
    const r = await classifyLink('https://gone.example.com', {
      fetchFn: fetchThrowing(dnsErr),
      safeFn: SAFE,
    });
    expect(r.status).toBe('dead');
    if (r.status === 'dead') {
      expect(r.cause).toBe('DNS failure');
    }
  });

  it('timeout → timeout result', async () => {
    // Simulate abort: reject with AbortError when signal fires
    const fetchFn = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal as AbortSignal | undefined;
          if (signal?.aborted) {
            reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
            return;
          }
          signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
          });
        }),
    ) as unknown as typeof fetch;

    const r = await classifyLink('https://slow.example.com', {
      fetchFn,
      safeFn: SAFE,
      timeoutMs: 50,
    });
    expect(r.status).toBe('timeout');
  });
});

describe('classifyLink – SSRF on initial URL', () => {
  it('SSRF rejection before fetch → skipped (not dead)', async () => {
    const r = await classifyLink('http://192.168.1.1/admin', {
      fetchFn: fetchReturning(makeResponse(200)),
      safeFn: UNSAFE,
    });
    expect(r.status).toBe('skipped');
    if (r.status === 'skipped') {
      expect(r.reason).toBe('Private or local address, not checked');
    }
  });

  it('SSRF-skipped link does not expose "SSRF" in reason (user-friendly message)', async () => {
    const r = await classifyLink('http://10.0.0.1/secret', {
      fetchFn: fetchReturning(makeResponse(200)),
      safeFn: UNSAFE,
    });
    expect(r.status).toBe('skipped');
    if (r.status === 'skipped') {
      // reason should be user-friendly, not a raw SSRF error message
      expect(r.reason).not.toMatch(/^SSRF:/i);
      expect(r.reason.length).toBeGreaterThan(0);
    }
  });
});

describe('classifyLink – HEAD 405 fallback', () => {
  it('falls back to GET when HEAD returns 405', async () => {
    const fetchFn = vi.fn().mockImplementation(
      async (_url: string, init?: RequestInit) => {
        if (init?.method === 'HEAD') return makeResponse(405);
        return makeResponse(200);
      },
    ) as unknown as typeof fetch;

    const r = await classifyLink('https://nohead.example.com', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('alive');
  });
});

describe('classifyLink – soft-dead redirects', () => {
  it('cross-domain redirect from path to root → dead with cause', async () => {
    // http://www.geocities.com/SiliconValley/Heights/1234/ → https://www.yahoo.com/
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('geocities.com')) {
        return makeResponse(301, { location: 'https://www.yahoo.com/' });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('http://www.geocities.com/SiliconValley/Heights/1234/', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('dead');
    if (r.status === 'dead') {
      expect(r.cause).toBe('Redirects to an unrelated home page');
    }
  });

  it('same-domain http→https redirect → redirected (not dead)', async () => {
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('http://')) {
        return makeResponse(301, { location: url.replace('http://', 'https://') });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('http://example.com/article/123', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('redirected');
  });

  it('same-domain www→apex redirect → redirected (not dead)', async () => {
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('www.example.com')) {
        return makeResponse(301, { location: 'https://example.com/article/123' });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('https://www.example.com/article/123', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('redirected');
  });

  it('cross-domain redirect to deep path → redirected (not dead)', async () => {
    // The target has a deep path, so it is likely a real redirect, not a home page bounce
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('old.example.com')) {
        return makeResponse(301, { location: 'https://new.example.org/docs/article/123' });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('https://old.example.com/docs/article/123', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('redirected');
  });

  it('link with root-only path that redirects to another domain root → redirected (not dead)', async () => {
    // Original URL has no meaningful path, so soft-dead rule does not apply
    const fetchFn = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('old-domain.com')) {
        return makeResponse(301, { location: 'https://new-domain.com/' });
      }
      return makeResponse(200);
    }) as unknown as typeof fetch;

    const r = await classifyLink('https://old-domain.com/', {
      fetchFn,
      safeFn: SAFE,
    });
    expect(r.status).toBe('redirected');
  });
});
