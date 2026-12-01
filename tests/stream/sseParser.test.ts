import { describe, it, expect } from 'vitest';
import { parseSSEBuffer } from '@/lib/stream/sseParser';

// ── helpers ────────────────────────────────────────────────────────────────

function frame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// ── tests ──────────────────────────────────────────────────────────────────

describe('parseSSEBuffer', () => {
  it('parses a single complete start frame', () => {
    const input = frame('start', { total: 5, capped: false });
    const { events, remainder } = parseSSEBuffer(input);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'start', payload: { total: 5, capped: false } });
    expect(remainder).toBe('');
  });

  it('parses a result frame with a dead link', () => {
    const data = {
      data: {
        type: 'dead',
        url: 'https://gone.example.com/',
        text: 'Gone page',
        cause: '404 Not Found',
        snapshot: { found: false },
      },
    };
    const input = frame('result', data);
    const { events } = parseSSEBuffer(input);
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe('result');
    if (events[0].event === 'result') {
      expect(events[0].payload.data.type).toBe('dead');
    }
  });

  it('parses a done frame', () => {
    const summary = {
      total: 3, alive: 1, redirected: 0, dead: 1,
      resurrected: 1, lost: 0, timedOut: 0, skipped: 1,
    };
    const input = frame('done', { summary });
    const { events } = parseSSEBuffer(input);
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe('done');
    if (events[0].event === 'done') {
      expect(events[0].payload.summary.total).toBe(3);
    }
  });

  it('parses multiple frames from one chunk', () => {
    const input =
      frame('start', { total: 2, capped: false }) +
      frame('result', { data: { type: 'alive', url: 'https://a.example/' } }) +
      frame('done', { summary: { total: 1, alive: 1, redirected: 0, dead: 0, resurrected: 0, lost: 0, timedOut: 0, skipped: 0 } });

    const { events } = parseSSEBuffer(input);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.event)).toEqual(['start', 'result', 'done']);
  });

  it('holds an incomplete frame in remainder and completes it on the next call', () => {
    // Split the frame across two chunks
    const full = frame('start', { total: 5, capped: true });
    const cut = Math.floor(full.length / 2);
    const chunk1 = full.slice(0, cut);
    const chunk2 = full.slice(cut);

    const first = parseSSEBuffer(chunk1);
    expect(first.events).toHaveLength(0);
    expect(first.remainder).toBe(chunk1); // nothing completed yet

    const second = parseSSEBuffer(first.remainder + chunk2);
    expect(second.events).toHaveLength(1);
    expect(second.events[0]).toEqual({ event: 'start', payload: { total: 5, capped: true } });
    expect(second.remainder).toBe('');
  });

  it('handles a frame split exactly on the \\n\\n boundary', () => {
    const full = frame('start', { total: 1, capped: false });
    // Send all but the final \n of the \n\n delimiter
    const withoutLastNewline = full.slice(0, full.length - 1);

    const first = parseSSEBuffer(withoutLastNewline);
    expect(first.events).toHaveLength(0);

    const second = parseSSEBuffer(first.remainder + '\n');
    expect(second.events).toHaveLength(1);
    expect(second.events[0].event).toBe('start');
  });

  it('skips a frame that has no data: line', () => {
    const noData = 'event: start\n\n';
    const { events } = parseSSEBuffer(noData);
    expect(events).toHaveLength(0);
  });

  it('skips a frame that has no event: line', () => {
    const noEvent = 'data: {"total":5,"capped":false}\n\n';
    const { events } = parseSSEBuffer(noEvent);
    expect(events).toHaveLength(0);
  });

  it('skips a frame with malformed JSON', () => {
    const bad = 'event: start\ndata: {not json}\n\n';
    const { events } = parseSSEBuffer(bad);
    expect(events).toHaveLength(0);
  });

  it('returns empty events and empty remainder for whitespace-only input', () => {
    // A single whitespace string with no \n\n delimiter has nothing to split.
    const { events, remainder } = parseSSEBuffer('   ');
    expect(events).toHaveLength(0);
    expect(remainder).toBe('   ');
  });

  it('returns empty events for a string that is only separators', () => {
    // \n\n creates one empty frame (skipped) and an empty remainder.
    const { events, remainder } = parseSSEBuffer('\n\n');
    expect(events).toHaveLength(0);
    expect(remainder).toBe('');
  });

  it('skips unknown event names gracefully', () => {
    const input = frame('unknown-event', { foo: 'bar' });
    const { events } = parseSSEBuffer(input);
    expect(events).toHaveLength(0);
  });

  it('accumulates multiple calls correctly with interleaved partial frames', () => {
    // Three complete frames delivered as: frame1 | partial frame2 | rest of frame2 + frame3
    const f1 = frame('start', { total: 3, capped: false });
    const f2 = frame('result', { data: { type: 'alive', url: 'https://b.example/' } });
    const f3 = frame('done', { summary: { total: 1, alive: 1, redirected: 0, dead: 0, resurrected: 0, lost: 0, timedOut: 0, skipped: 0 } });

    const cut = Math.floor(f2.length / 2);

    const r1 = parseSSEBuffer(f1 + f2.slice(0, cut));
    expect(r1.events).toHaveLength(1); // only f1
    expect(r1.events[0].event).toBe('start');

    const r2 = parseSSEBuffer(r1.remainder + f2.slice(cut) + f3);
    expect(r2.events).toHaveLength(2); // f2 and f3
    expect(r2.events[0].event).toBe('result');
    expect(r2.events[1].event).toBe('done');
  });
});
