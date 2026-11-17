/**
 * Integration tests for POST /api/check-links.
 *
 * All src/lib modules are mocked — no network calls.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks (must be hoisted before imports) ────────────────────────────

vi.mock('@/lib/extract/links', () => ({
  extractLinks: vi.fn(),
}));
vi.mock('@/lib/check/classify', () => ({
  classifyLink: vi.fn(),
}));
vi.mock('@/lib/archive/select', () => ({
  selectSnapshot: vi.fn(),
}));
vi.mock('@/lib/check/pageLoader', () => ({
  loadPage: vi.fn(),
}));
vi.mock('@/lib/check/ssrf', () => ({
  isSafeUrl: vi.fn(),
}));

import { POST } from '@/app/api/check-links/route';
import { extractLinks } from '@/lib/extract/links';
import { classifyLink } from '@/lib/check/classify';
import { selectSnapshot } from '@/lib/archive/select';
import { loadPage } from '@/lib/check/pageLoader';
import { isSafeUrl } from '@/lib/check/ssrf';
import type { ExtractionResult, ClassifiedLink } from '@/lib/types';
import { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/check-links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Drain an SSE ReadableStream into parsed event frames. */
async function drainSse(
  res: Response,
): Promise<Array<{ event: string; data: unknown }>> {
  const text = await res.text();
  const frames: Array<{ event: string; data: unknown }> = [];
  // SSE frames are separated by blank lines
  const rawFrames = text.split('\n\n').filter((f) => f.trim());
  for (const frame of rawFrames) {
    const lines = frame.split('\n');
    let event = '';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event: ')) event = line.slice(7).trim();
      else if (line.startsWith('data: ')) dataLine = line.slice(6).trim();
    }
    if (event && dataLine) {
      frames.push({ event, data: JSON.parse(dataLine) as unknown });
    }
  }
  return frames;
}

function mockExtract(links: Array<{ url: string; text?: string }>): ExtractionResult {
  return {
    links: links.map((l) => ({ url: l.url, text: l.text, occurrences: 1 })),
    capped: false,
    format: 'text',
  };
}

function aliveClassify(url: string): ClassifiedLink {
  return { status: 'alive', url };
}

function deadClassify(url: string, cause = '404 Not Found'): ClassifiedLink {
  return { status: 'dead', url, cause };
}

function foundSnapshot(): { selection: import('@/lib/types').SnapshotSelection; firstSeen?: string; lastSeenAlive?: string } {
  return {
    selection: {
      found: true,
      default: {
        url: 'https://web.archive.org/web/20221015/https://gone.example',
        timestamp: '20221015120000',
        statusCode: 200,
      },
    },
  };
}

const notFoundSnapshot: { selection: import('@/lib/types').SnapshotSelection } = { selection: { found: false } };

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/check-links – input validation', () => {
  it('returns 400 for malformed JSON', async () => {
    const req = new NextRequest('http://localhost/api/check-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when type is missing', async () => {
    const res = await POST(makeRequest({ input: 'https://example.com' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when input is missing', async () => {
    const res = await POST(makeRequest({ type: 'text' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty input', async () => {
    const res = await POST(makeRequest({ type: 'text', input: '   ' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 for unknown type', async () => {
    const res = await POST(makeRequest({ type: 'xml', input: 'foo' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when no links are found', async () => {
    vi.mocked(extractLinks).mockReturnValue({
      links: [],
      capped: false,
      format: 'text',
    });
    const res = await POST(makeRequest({ type: 'text', input: 'no urls here' }));
    expect(res.status).toBe(400);
  });
});

describe('POST /api/check-links – URL input type', () => {
  it('returns 400 when page URL fails SSRF check', async () => {
    vi.mocked(isSafeUrl).mockResolvedValue({
      safe: false,
      reason: 'private/reserved IPv4 address: 192.168.1.1',
    });
    const res = await POST(makeRequest({ type: 'url', input: 'http://192.168.1.1' }));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('SSRF');
  });

  it('returns 400 when page URL cannot be fetched', async () => {
    vi.mocked(isSafeUrl).mockResolvedValue({ safe: true });
    vi.mocked(loadPage).mockResolvedValue({ ok: false, reason: 'HTTP 404' });
    const res = await POST(
      makeRequest({ type: 'url', input: 'https://example.com/not-found' }),
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('404');
  });

  it('extracts links from fetched page HTML', async () => {
    vi.mocked(isSafeUrl).mockResolvedValue({ safe: true });
    vi.mocked(loadPage).mockResolvedValue({
      ok: true,
      body: '<a href="https://target.example">link</a>',
      contentType: 'text/html',
    });
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'https://target.example' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue(aliveClassify('https://target.example'));

    const res = await POST(makeRequest({ type: 'url', input: 'https://page.example' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const frames = await drainSse(res);
    const startFrame = frames.find((f) => f.event === 'start');
    expect(startFrame).toBeDefined();
    expect((startFrame!.data as { total: number }).total).toBe(1);
  });
});

describe('POST /api/check-links – SSE stream structure', () => {
  it('emits start, result(s), and done events', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([
        { url: 'https://alive.example' },
        { url: 'https://dead.example', text: 'Dead Link' },
      ]),
    );
    vi.mocked(classifyLink)
      .mockResolvedValueOnce(aliveClassify('https://alive.example'))
      .mockResolvedValueOnce(deadClassify('https://dead.example'));
    vi.mocked(selectSnapshot).mockResolvedValue(foundSnapshot());

    const res = await POST(makeRequest({ type: 'text', input: 'https://alive.example https://dead.example' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const frames = await drainSse(res);
    const events = frames.map((f) => f.event);

    expect(events).toContain('start');
    expect(events).toContain('result');
    expect(events).toContain('done');

    // start event shape
    const start = frames.find((f) => f.event === 'start')!.data as {
      total: number;
      capped: boolean;
    };
    expect(start.total).toBe(2);
    expect(start.capped).toBe(false);
  });

  it('done event has correct EpitaphSummary shape', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'https://alive.example' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue(aliveClassify('https://alive.example'));

    const res = await POST(makeRequest({ type: 'text', input: 'https://alive.example' }));
    const frames = await drainSse(res);
    const done = frames.find((f) => f.event === 'done')!.data as {
      summary: {
        total: number; alive: number; redirected: number; dead: number;
        resurrected: number; lost: number; timedOut: number; skipped: number;
      };
    };
    expect(done.summary).toEqual({
      total: 1, alive: 1, redirected: 0, dead: 0,
      resurrected: 0, lost: 0, timedOut: 0, skipped: 0,
    });
  });

  it('stream closes after done event (no extra frames)', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'https://example.com' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue(aliveClassify('https://example.com'));

    const res = await POST(makeRequest({ type: 'text', input: 'https://example.com' }));
    const frames = await drainSse(res);
    const doneIdx = frames.findIndex((f) => f.event === 'done');
    expect(doneIdx).toBeGreaterThanOrEqual(0);
    expect(frames.length).toBe(doneIdx + 1); // nothing after done
  });

  it('result events contain valid LinkResult JSON', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'https://dead.example', text: 'Dead' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue(deadClassify('https://dead.example'));
    vi.mocked(selectSnapshot).mockResolvedValue(notFoundSnapshot);

    const res = await POST(makeRequest({ type: 'text', input: 'https://dead.example' }));
    const frames = await drainSse(res);
    // Two result frames: preliminary (found:false placeholder) + updated after archive
    const resultFrames = frames.filter((f) => f.event === 'result');
    expect(resultFrames.length).toBeGreaterThanOrEqual(1);
    const lastResult = resultFrames[resultFrames.length - 1].data as {
      data: { type: string; url: string; cause: string; snapshot: { found: boolean } };
    };
    expect(lastResult.data.type).toBe('dead');
    expect(lastResult.data.url).toBe('https://dead.example');
    expect(lastResult.data.snapshot.found).toBe(false);
  });

  it('capped flag is forwarded in start event', async () => {
    vi.mocked(extractLinks).mockReturnValue({
      links: [{ url: 'https://example.com', occurrences: 1 }],
      capped: true,
      format: 'text',
    });
    vi.mocked(classifyLink).mockResolvedValue(aliveClassify('https://example.com'));

    const res = await POST(makeRequest({ type: 'text', input: 'x'.repeat(100) }));
    const frames = await drainSse(res);
    const start = frames.find((f) => f.event === 'start')!.data as { capped: boolean };
    expect(start.capped).toBe(true);
  });
});

describe('POST /api/check-links – skipped links', () => {
  it('skipped link is emitted as type "skipped" and not sent to archive', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'http://192.168.1.1/admin' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue({
      status: 'skipped',
      url: 'http://192.168.1.1/admin',
      reason: 'Private or local address, not checked',
    });

    const res = await POST(makeRequest({ type: 'text', input: 'http://192.168.1.1/admin' }));
    const frames = await drainSse(res);

    const resultFrames = frames.filter((f) => f.event === 'result');
    expect(resultFrames.length).toBe(1);
    const result = (resultFrames[0].data as { data: { type: string; reason: string } }).data;
    expect(result.type).toBe('skipped');
    expect(result.reason).toBe('Private or local address, not checked');

    // selectSnapshot must NOT have been called
    expect(vi.mocked(selectSnapshot)).not.toHaveBeenCalled();
  });

  it('skipped link is counted in summary.skipped', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'http://10.0.0.1' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue({
      status: 'skipped',
      url: 'http://10.0.0.1',
      reason: 'Private or local address, not checked',
    });

    const res = await POST(makeRequest({ type: 'text', input: 'http://10.0.0.1' }));
    const frames = await drainSse(res);
    const done = frames.find((f) => f.event === 'done')!.data as {
      summary: { skipped: number; dead: number };
    };
    expect(done.summary.skipped).toBe(1);
    expect(done.summary.dead).toBe(0);
  });
});

describe('POST /api/check-links – archive concurrency', () => {
  it('calls selectSnapshot for each dead link', async () => {
    const deadLinks = [
      { url: 'https://dead1.example' },
      { url: 'https://dead2.example' },
    ];
    vi.mocked(extractLinks).mockReturnValue(mockExtract(deadLinks));
    vi.mocked(classifyLink)
      .mockResolvedValueOnce(deadClassify('https://dead1.example'))
      .mockResolvedValueOnce(deadClassify('https://dead2.example'));
    vi.mocked(selectSnapshot).mockResolvedValue(notFoundSnapshot);

    const res = await POST(makeRequest({ type: 'text', input: 'x' }));
    await drainSse(res);

    expect(vi.mocked(selectSnapshot)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(selectSnapshot)).toHaveBeenCalledWith('https://dead1.example');
    expect(vi.mocked(selectSnapshot)).toHaveBeenCalledWith('https://dead2.example');
  });

  it('does not call selectSnapshot for alive links', async () => {
    vi.mocked(extractLinks).mockReturnValue(
      mockExtract([{ url: 'https://alive.example' }]),
    );
    vi.mocked(classifyLink).mockResolvedValue(aliveClassify('https://alive.example'));

    const res = await POST(makeRequest({ type: 'text', input: 'x' }));
    await drainSse(res);

    expect(vi.mocked(selectSnapshot)).not.toHaveBeenCalled();
  });
});
