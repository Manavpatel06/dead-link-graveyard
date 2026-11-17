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
  it('SSRF rejection before fetch → dead', async () => {
    const r = await classifyLink('http://10.0.0.1', {
      fetchFn: fetchReturning(makeResponse(200)),
      safeFn: UNSAFE,
    });
    expect(r.status).toBe('dead');
    if (r.status === 'dead') {
      expect(r.cause).toMatch(/SSRF/i);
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
