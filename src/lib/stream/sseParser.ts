/**
 * Pure SSE frame parser.
 *
 * Accepts a raw text chunk (may be a partial frame or contain multiple frames)
 * and a leftover buffer from the previous call.  Returns the parsed frames and
 * the new leftover buffer to pass on the next call.
 *
 * Each SSE message block is delimited by a blank line (\n\n).
 * Within a block, lines starting with "event: " carry the event name and lines
 * starting with "data: " carry the JSON payload.
 */

import type { ParsedStreamEvent } from './events';

export interface ParseResult {
  events: ParsedStreamEvent[];
  /** Remaining text that did not form a complete frame yet. */
  remainder: string;
}

/**
 * Parse one or more complete SSE frames out of `buffer`.
 *
 * @param buffer - Accumulated text including the new chunk appended by the caller.
 * @returns Parsed events and leftover text for the next call.
 */
export function parseSSEBuffer(buffer: string): ParseResult {
  const events: ParsedStreamEvent[] = [];

  // Split on blank lines (frame separator).
  const frames = buffer.split('\n\n');
  // The last segment may be an incomplete frame — keep it for next time.
  const remainder = frames.pop() ?? '';

  for (const frame of frames) {
    const trimmed = frame.trim();
    if (!trimmed) continue;

    let eventName = '';
    let dataLine = '';

    for (const line of trimmed.split('\n')) {
      if (line.startsWith('event: ')) {
        eventName = line.slice(7).trim();
      } else if (line.startsWith('data: ')) {
        dataLine = line.slice(6).trim();
      }
    }

    if (!eventName || !dataLine) continue;

    let payload: unknown;
    try {
      payload = JSON.parse(dataLine);
    } catch {
      continue; // malformed JSON — skip frame
    }

    const parsed = toTypedEvent(eventName, payload);
    if (parsed) events.push(parsed);
  }

  return { events, remainder };
}

function toTypedEvent(event: string, payload: unknown): ParsedStreamEvent | null {
  if (typeof payload !== 'object' || payload === null) return null;

  if (event === 'start') {
    const p = payload as Record<string, unknown>;
    if (typeof p.total === 'number' && typeof p.capped === 'boolean') {
      return { event: 'start', payload: { total: p.total, capped: p.capped } };
    }
    return null;
  }

  if (event === 'result') {
    const p = payload as Record<string, unknown>;
    if (p.data !== undefined) {
      return { event: 'result', payload: { data: p.data as import('@/lib/types').LinkResult } };
    }
    return null;
  }

  if (event === 'done') {
    const p = payload as Record<string, unknown>;
    if (p.summary !== undefined) {
      return { event: 'done', payload: { summary: p.summary as import('@/lib/types').EpitaphSummary } };
    }
    return null;
  }

  if (event === 'error') {
    const p = payload as Record<string, unknown>;
    if (typeof p.url === 'string' && typeof p.message === 'string') {
      return { event: 'error', payload: { url: p.url, message: p.message } };
    }
    return null;
  }

  return null;
}
