import { describe, it, expect } from 'vitest';
import { queryCdx } from '@/lib/archive/cdx';

/** Build a minimal CDX JSON response (array-of-arrays with header row). */
function cdxResponse(
  rows: Array<[string, string, string]>,
  status = 200,
): typeof fetch {
  const body = [['timestamp', 'statuscode', 'original'], ...rows];
  return async (input: RequestInfo | URL) => {
    const url = input.toString();
    // Simulate limit=-1 (latest 200) query returning the last 200 row
    if (url.includes('filter=statuscode%3A200') && url.includes('limit=-1')) {
      const alive = rows.filter(([, sc]) => sc === '200');
      const last = alive.length > 0 ? [alive[alive.length - 1]] : [];
      return new Response(
        JSON.stringify([['timestamp', 'statuscode', 'original'], ...last]),
        { status },
      ) as Response;
    }
    return new Response(JSON.stringify(body), { status }) as Response;
  };
}

function emptyFetch(): typeof fetch {
  return async () =>
    new Response(JSON.stringify([['timestamp', 'statuscode', 'original']]), {
      status: 200,
    }) as Response;
}

function errorFetch(status: number): typeof fetch {
  return async () => new Response('', { status }) as Response;
}

function throwFetch(): typeof fetch {
  return async () => {
    throw new Error('network error');
  };
}

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('queryCdx – normal response', () => {
  it('parses earliest and latestAlive from a multi-row response', async () => {
    const rows: Array<[string, string, string]> = [
      ['20100101120000', '200', 'https://example.com'],
      ['20150601120000', '200', 'https://example.com'],
      ['20200101120000', '404', 'https://example.com'],
      ['20221015120000', '200', 'https://example.com'],
    ];
    const r = await queryCdx('https://example.com', {}, cdxResponse(rows));

    expect(r.earliest?.timestamp).toBe('20100101120000');
    expect(r.latestAlive?.timestamp).toBe('20221015120000');
    expect(r.latestAlive?.statusCode).toBe(200);
    expect(r.all.length).toBeGreaterThanOrEqual(4);
  });

  it('builds a correct Wayback replay URL', async () => {
    const rows: Array<[string, string, string]> = [
      ['20221015120000', '200', 'https://example.com'],
    ];
    const r = await queryCdx('https://example.com', {}, cdxResponse(rows));
    expect(r.earliest?.url).toBe(
      'https://web.archive.org/web/20221015120000/https://example.com',
    );
  });
});

describe('queryCdx – empty response', () => {
  it('returns empty all and undefined earliest/latestAlive', async () => {
    const r = await queryCdx('https://gone.example.com', {}, emptyFetch());
    expect(r.all).toHaveLength(0);
    expect(r.earliest).toBeUndefined();
    expect(r.latestAlive).toBeUndefined();
  });
});

describe('queryCdx – no 200-status rows', () => {
  it('latestAlive is undefined when no 200 rows exist', async () => {
    const rows: Array<[string, string, string]> = [
      ['20100101120000', '301', 'https://example.com'],
      ['20200101120000', '404', 'https://example.com'],
    ];
    const r = await queryCdx('https://example.com', {}, cdxResponse(rows));
    expect(r.latestAlive).toBeUndefined();
    expect(r.earliest?.timestamp).toBe('20100101120000');
  });
});

describe('queryCdx – partial / malformed rows', () => {
  it('skips rows with fewer than 3 fields without throwing', async () => {
    // Return a body that includes a short row
    const fetchFn: typeof fetch = async (input) => {
      const url = input.toString();
      if (url.includes('limit=-1')) {
        return new Response(
          JSON.stringify([['timestamp', 'statuscode', 'original']]),
          { status: 200 },
        ) as Response;
      }
      return new Response(
        JSON.stringify([
          ['timestamp', 'statuscode', 'original'],
          ['20100101120000', '200', 'https://example.com'],
          ['short'],            // malformed — only 1 field
          ['20200101120000'],   // malformed — only 1 field
        ]),
        { status: 200 },
      ) as Response;
    };

    let r;
    expect(async () => {
      r = await queryCdx('https://example.com', {}, fetchFn);
    }).not.toThrow();

    r = await queryCdx('https://example.com', {}, fetchFn);
    expect(r.all.length).toBe(1);
    expect(r.earliest?.timestamp).toBe('20100101120000');
  });
});

describe('queryCdx – error handling', () => {
  it('HTTP 429 → returns empty result (unknown, not a miss)', async () => {
    const r = await queryCdx('https://example.com', {}, errorFetch(429));
    expect(r.all).toHaveLength(0);
    expect(r.earliest).toBeUndefined();
    expect(r.latestAlive).toBeUndefined();
  });

  it('network error → returns empty result', async () => {
    const r = await queryCdx('https://example.com', {}, throwFetch());
    expect(r.all).toHaveLength(0);
  });
});
