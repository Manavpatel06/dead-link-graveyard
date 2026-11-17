/**
 * Integration tests for POST /api/archive.
 *
 * All src/lib modules are mocked — no network calls.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('@/lib/archive/select', () => ({
  selectSnapshot: vi.fn(),
}));
vi.mock('@/lib/check/ssrf', () => ({
  isSafeUrl: vi.fn(),
}));

import { POST } from '@/app/api/archive/route';
import { selectSnapshot } from '@/lib/archive/select';
import { isSafeUrl } from '@/lib/check/ssrf';
import type { SnapshotSelection } from '@/lib/types';
import type { SnapshotWithDates } from '@/lib/archive/select';
import { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/archive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const FOUND: SnapshotWithDates = {
  selection: {
    found: true,
    default: {
      url: 'https://web.archive.org/web/20221015/https://gone.example',
      timestamp: '20221015120000',
      statusCode: 200,
    },
  },
};

const NOT_FOUND: SnapshotWithDates = { selection: { found: false } };

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isSafeUrl).mockResolvedValue({ safe: true });
});

describe('POST /api/archive – input validation', () => {
  it('returns 400 for malformed JSON', async () => {
    const req = new NextRequest('http://localhost/api/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when url is missing', async () => {
    const res = await POST(makeRequest({ pageDate: '2022-10-15' }));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('url');
  });

  it('returns 400 when url is empty string', async () => {
    const res = await POST(makeRequest({ url: '  ' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when url fails SSRF check', async () => {
    vi.mocked(isSafeUrl).mockResolvedValue({
      safe: false,
      reason: 'private/reserved IPv4 address: 10.0.0.1',
    });
    const res = await POST(makeRequest({ url: 'http://10.0.0.1' }));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('SSRF');
  });

  it('returns 400 when pageDate is not a string', async () => {
    const res = await POST(makeRequest({ url: 'https://gone.example', pageDate: 12345 }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when pageDate is an invalid date string', async () => {
    const res = await POST(makeRequest({ url: 'https://gone.example', pageDate: 'not-a-date' }));
    expect(res.status).toBe(400);
  });
});

describe('POST /api/archive – successful responses', () => {
  it('returns SnapshotSelection JSON when snapshot is found', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(FOUND);

    const res = await POST(makeRequest({ url: 'https://gone.example' }));
    expect(res.status).toBe(200);

    const json = await res.json() as SnapshotSelection;
    expect(json.found).toBe(true);
    if (json.found) {
      expect(json.default.timestamp).toBe('20221015120000');
      expect(json.default.statusCode).toBe(200);
      expect(json.default.url).toContain('archive.org');
    }
  });

  it('returns { found: false } when no snapshot exists', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(NOT_FOUND);

    const res = await POST(makeRequest({ url: 'https://totally-gone.example' }));
    expect(res.status).toBe(200);

    const json = await res.json() as SnapshotSelection;
    expect(json.found).toBe(false);
  });

  it('passes parsed pageDate to selectSnapshot', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(NOT_FOUND);

    const res = await POST(
      makeRequest({ url: 'https://gone.example', pageDate: '2022-10-15' }),
    );
    expect(res.status).toBe(200);

    const calls = vi.mocked(selectSnapshot).mock.calls;
    expect(calls.length).toBe(1);
    const [calledUrl, calledDate] = calls[0];
    expect(calledUrl).toBe('https://gone.example');
    expect(calledDate).toBeInstanceOf(Date);
    expect((calledDate as Date).toISOString().startsWith('2022-10-15')).toBe(true);
  });

  it('calls selectSnapshot without pageDate when not provided', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(FOUND);

    const res = await POST(makeRequest({ url: 'https://gone.example' }));
    expect(res.status).toBe(200);

    const calls = vi.mocked(selectSnapshot).mock.calls;
    expect(calls[0][1]).toBeUndefined();
  });

  it('response has correct Content-Type', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(NOT_FOUND);

    const res = await POST(makeRequest({ url: 'https://gone.example' }));
    expect(res.headers.get('content-type')).toContain('application/json');
  });
});

describe('POST /api/archive – SSRF scenarios', () => {
  it('calls isSafeUrl with the provided url', async () => {
    vi.mocked(selectSnapshot).mockResolvedValue(NOT_FOUND);

    await POST(makeRequest({ url: 'https://gone.example' }));

    expect(vi.mocked(isSafeUrl)).toHaveBeenCalledWith('https://gone.example');
  });

  it('blocks loopback address', async () => {
    vi.mocked(isSafeUrl).mockResolvedValue({
      safe: false,
      reason: 'private/reserved IPv4 address: 127.0.0.1',
    });
    const res = await POST(makeRequest({ url: 'http://127.0.0.1/secret' }));
    expect(res.status).toBe(400);
    expect(vi.mocked(selectSnapshot)).not.toHaveBeenCalled();
  });
});
