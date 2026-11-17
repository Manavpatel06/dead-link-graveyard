import type { AvailabilityResult, Snapshot } from '../types';

export const USER_AGENT =
  'dead-link-graveyard/1.0 (https://github.com/manavpatel/dead-link-graveyard; link-checker)';

const BASE_URL = 'https://archive.org/wayback/available';

/** Shape of the Wayback availability API JSON response. */
interface AvailabilityResponse {
  archived_snapshots?: {
    closest?: {
      url?: string;
      timestamp?: string;
      status?: string;
      available?: boolean;
    };
  };
}

type FetchFn = typeof fetch;

/**
 * Query the Wayback Machine availability API for a given URL.
 *
 * Per the archive-api rules:
 * - 429 and 5xx are treated as "unknown" (not a confirmed absence).
 * - No retries on 429.
 * - Network errors / malformed JSON are also "unknown".
 *
 * @param url        The original URL to look up.
 * @param timestamp  Optional 14-digit timestamp (YYYYMMDD) for nearest-snapshot lookup.
 * @param fetchFn    Injectable fetch (defaults to global fetch).
 */
export async function queryAvailability(
  url: string,
  timestamp?: string,
  fetchFn: FetchFn = fetch,
): Promise<AvailabilityResult> {
  const params = new URLSearchParams({ url });
  if (timestamp) params.set('timestamp', timestamp);

  const apiUrl = `${BASE_URL}?${params.toString()}`;

  let res: Response;
  try {
    res = await fetchFn(apiUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `network error: ${msg}` };
  }

  // 429 and 5xx → unknown, not a confirmed miss
  if (res.status === 429) {
    return { ok: false, reason: 'rate-limited' };
  }
  if (res.status >= 500) {
    return { ok: false, reason: `server error: HTTP ${res.status}` };
  }
  if (!res.ok) {
    return { ok: false, reason: `HTTP ${res.status}` };
  }

  let body: AvailabilityResponse;
  try {
    body = (await res.json()) as AvailabilityResponse;
  } catch {
    return { ok: false, reason: 'malformed JSON response' };
  }

  const closest = body?.archived_snapshots?.closest;
  // Empty archived_snapshots object or missing closest → no capture (unknown)
  if (!closest?.available || !closest.url || !closest.timestamp) {
    return { ok: false, reason: 'no snapshot available' };
  }

  const snapshot: Snapshot = {
    url: closest.url,
    timestamp: closest.timestamp,
    statusCode: parseInt(closest.status ?? '0', 10),
  };

  return { ok: true, snapshot };
}
