import { describe, it, expect } from 'vitest';
import { queryAvailability } from '@/lib/archive/availability';

function jsonFetch(body: unknown, status = 200): typeof fetch {
  return async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }) as Response;
}

function rawFetch(text: string, status = 200): typeof fetch {
  return async () => new Response(text, { status }) as Response;
}

function throwFetch(err: Error): typeof fetch {
  return async () => {
    throw err;
  };
}

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('queryAvailability – snapshot found', () => {
  it('returns ok:true with parsed snapshot', async () => {
    const r = await queryAvailability(
      'https://example.com',
      undefined,
      jsonFetch({
        archived_snapshots: {
          closest: {
            available: true,
            url: 'https://web.archive.org/web/20221015120000/https://example.com',
            timestamp: '20221015120000',
            status: '200',
          },
        },
      }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.snapshot.url).toContain('archive.org');
      expect(r.snapshot.timestamp).toBe('20221015120000');
      expect(r.snapshot.statusCode).toBe(200);
    }
  });

  it('passes timestamp parameter to the API URL', async () => {
    let capturedUrl = '';
    const fetchFn: typeof fetch = async (input) => {
      capturedUrl = input.toString();
      return new Response(
        JSON.stringify({
          archived_snapshots: {
            closest: {
              available: true,
              url: 'https://web.archive.org/web/20090301000000/https://example.com',
              timestamp: '20090301000000',
              status: '200',
            },
          },
        }),
        { status: 200 },
      ) as Response;
    };
    await queryAvailability('https://example.com', '20090301', fetchFn);
    expect(capturedUrl).toContain('timestamp=20090301');
  });
});

describe('queryAvailability – no snapshot', () => {
  it('returns ok:false when archived_snapshots is empty', async () => {
    const r = await queryAvailability(
      'https://gone.example.com',
      undefined,
      jsonFetch({ archived_snapshots: {} }),
    );
    expect(r.ok).toBe(false);
  });

  it('returns ok:false when available is false', async () => {
    const r = await queryAvailability(
      'https://gone.example.com',
      undefined,
      jsonFetch({
        archived_snapshots: {
          closest: { available: false },
        },
      }),
    );
    expect(r.ok).toBe(false);
  });
});

describe('queryAvailability – error cases', () => {
  it('HTTP 429 → ok:false with reason "rate-limited"', async () => {
    const r = await queryAvailability(
      'https://example.com',
      undefined,
      rawFetch('', 429),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('rate-limited');
  });

  it('HTTP 500 → ok:false (server error, treated as unknown)', async () => {
    const r = await queryAvailability(
      'https://example.com',
      undefined,
      rawFetch('', 500),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/server error/i);
  });

  it('malformed JSON → ok:false', async () => {
    const r = await queryAvailability(
      'https://example.com',
      undefined,
      rawFetch('not json at all', 200),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/malformed/i);
  });

  it('network error → ok:false', async () => {
    const r = await queryAvailability(
      'https://example.com',
      undefined,
      throwFetch(new Error('connection refused')),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/network error/i);
  });
});
