/**
 * Typed SSE frame payloads for the /api/check-links stream.
 *
 * The SSE `event:` line carries the event name.
 * The SSE `data:` line carries the JSON payload described by these types.
 *
 * Both the route handler (server) and the graveyard page (client) import
 * from here so the two sides cannot drift apart.
 */

import type { LinkResult, EpitaphSummary } from '@/lib/types';

export type StartPayload = { total: number; capped: boolean };
export type ResultPayload = { data: LinkResult };
export type DonePayload = { summary: EpitaphSummary };
export type ErrorPayload = { url: string; message: string };

/** Discriminated union of all stream frames after parsing. */
export type ParsedStreamEvent =
  | { event: 'start'; payload: StartPayload }
  | { event: 'result'; payload: ResultPayload }
  | { event: 'done'; payload: DonePayload }
  | { event: 'error'; payload: ErrorPayload };
