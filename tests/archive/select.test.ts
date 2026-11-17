import { describe, it, expect, vi } from 'vitest';
import { selectSnapshot } from '@/lib/archive/select';
import type { AvailabilityResult, CdxResult, Snapshot } from '@/lib/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function snap(timestamp: string, statusCode = 200): Snapshot {
  return {
    url: `https://web.archive.org/web/${timestamp}/https://example.com`,
    timestamp,
    statusCode,
  };
}

function cdxResult(opts: Partial<CdxResult> = {}): CdxResult {
  return {
    earliest: opts.earliest,
    latestAlive: opts.latestAlive,
    all: opts.all ?? [],
  };
}

function availResult(snapshot?: Snapshot): AvailabilityResult {
  if (snapshot) return { ok: true, snapshot };
  return { ok: false, reason: 'no snapshot available' };
}

type AvailFn = (url: string, timestamp?: string) => Promise<AvailabilityResult>;
type CdxFn = (url: string, options?: unknown) => Promise<CdxResult>;

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('selectSnapshot – default is latest 200 from CDX', () => {
  it('uses CDX latestAlive as the default snapshot', async () => {
    const latestAlive = snap('20221015120000', 200);
    const cdxFn = vi.fn().mockResolvedValue(
      cdxResult({ latestAlive, all: [snap('20100101', 200), latestAlive] }),
    ) as unknown as CdxFn;
    const availFn = vi.fn().mockResolvedValue(availResult()) as unknown as AvailFn;

    const r = await selectSnapshot('https://example.com', undefined, {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.default.timestamp).toBe('20221015120000');
    }
  });

  it('falls back to availability API when CDX has no 200 rows', async () => {
    const availSnap = snap('20200601120000', 200);
    const cdxFn = vi.fn().mockResolvedValue(cdxResult()) as unknown as CdxFn;
    const availFn = vi
      .fn()
      .mockResolvedValue(availResult(availSnap)) as unknown as AvailFn;

    const r = await selectSnapshot('https://example.com', undefined, {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.default.timestamp).toBe('20200601120000');
    }
  });
});

describe('selectSnapshot – near-date snapshot', () => {
  it('includes nearDate when a snapshot near pageDate differs from default', async () => {
    const latestAlive = snap('20221015120000', 200);
    const nearSnap = snap('20150601120000', 200);

    const cdxFn = vi
      .fn()
      .mockImplementation(async (_url: string, opts: { filter?: string; from?: string; to?: string } = {}) => {
        if (opts.filter === 'statuscode:200') {
          return cdxResult({ latestAlive, all: [nearSnap, latestAlive] });
        }
        // near-date query
        return cdxResult({ all: [nearSnap] });
      }) as unknown as CdxFn;
    const availFn = vi.fn().mockResolvedValue(availResult()) as unknown as AvailFn;

    const pageDate = new Date('2015-06-01');
    const r = await selectSnapshot('https://example.com', pageDate, {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.default.timestamp).toBe('20221015120000');
      expect(r.nearDate?.timestamp).toBe('20150601120000');
    }
  });

  it('does not set nearDate when nearest snapshot equals default', async () => {
    const latestAlive = snap('20221015120000', 200);

    const cdxFn = vi
      .fn()
      .mockImplementation(async (_url: string, opts: { filter?: string } = {}) => {
        if (opts.filter === 'statuscode:200') {
          return cdxResult({ latestAlive, all: [latestAlive] });
        }
        return cdxResult({ all: [latestAlive] });
      }) as unknown as CdxFn;
    const availFn = vi.fn().mockResolvedValue(availResult()) as unknown as AvailFn;

    const r = await selectSnapshot('https://example.com', new Date('2022-10-15'), {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.nearDate).toBeUndefined();
    }
  });
});

describe('selectSnapshot – fallback to any snapshot', () => {
  it('uses a non-200 snapshot when no 200 exists anywhere', async () => {
    const anySnap = snap('20100101120000', 301);
    const cdxFn = vi
      .fn()
      .mockImplementation(async (_url: string, opts: { filter?: string } = {}) => {
        if (opts.filter === 'statuscode:200') return cdxResult();
        return cdxResult({ all: [anySnap] });
      }) as unknown as CdxFn;
    const availFn = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: 'no snapshot available' }) as unknown as AvailFn;

    const r = await selectSnapshot('https://example.com', undefined, {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.default.statusCode).toBe(301);
    }
  });
});

describe('selectSnapshot – no capture at all', () => {
  it('returns { found: false } when nothing exists', async () => {
    const cdxFn = vi.fn().mockResolvedValue(cdxResult()) as unknown as CdxFn;
    const availFn = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: 'no snapshot available' }) as unknown as AvailFn;

    const r = await selectSnapshot('https://neverwas.example.com', undefined, {
      availFn,
      cdxFn,
    });

    expect(r.found).toBe(false);
  });
});

describe('selectSnapshot – back-off on 5xx', () => {
  it('retries availability on server errors with delays', async () => {
    const latestAlive = snap('20221015120000', 200);
    let availCallCount = 0;
    const availFn = vi.fn().mockImplementation(async () => {
      availCallCount++;
      if (availCallCount < 2) {
        return { ok: false, reason: 'server error: HTTP 503' };
      }
      return availResult(latestAlive);
    }) as unknown as AvailFn;

    // CDX returns nothing so availability is tried
    const cdxFn = vi.fn().mockResolvedValue(cdxResult()) as unknown as CdxFn;

    const sleepFn = vi.fn().mockResolvedValue(undefined);

    const r = await selectSnapshot('https://example.com', undefined, {
      availFn,
      cdxFn,
    }, sleepFn);

    // Should have called availability at least twice (initial + 1 retry)
    expect(availCallCount).toBeGreaterThanOrEqual(2);
    // Sleep should have been called with 1000ms
    expect(sleepFn).toHaveBeenCalledWith(1000);
    expect(r.found).toBe(true);
  });

  it('does NOT retry on 429 from availability', async () => {
    let availCallCount = 0;
    const availFn = vi.fn().mockImplementation(async () => {
      availCallCount++;
      return { ok: false, reason: 'rate-limited' };
    }) as unknown as AvailFn;

    const cdxFn = vi.fn().mockResolvedValue(cdxResult()) as unknown as CdxFn;
    const sleepFn = vi.fn().mockResolvedValue(undefined);

    await selectSnapshot('https://example.com', undefined, { availFn, cdxFn }, sleepFn);

    // 429 should NOT trigger a retry, so sleep should not be called for availability
    expect(availCallCount).toBe(1);
  });
});
