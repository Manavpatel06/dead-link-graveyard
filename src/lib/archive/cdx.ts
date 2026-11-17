import type { CdxResult, Snapshot } from '../types';
import { USER_AGENT } from './availability';

const CDX_URL = 'https://web.archive.org/cdx/search/cdx';
const WAYBACK_BASE = 'https://web.archive.org/web';

export interface CdxOptions {
  limit?: number;
  filter?: string;
  from?: string;
  to?: string;
}

type FetchFn = typeof fetch;

/** Build the full Wayback replay URL from a timestamp and original URL. */
function replayUrl(timestamp: string, original: string): string {
  return `${WAYBACK_BASE}/${timestamp}/${original}`;
}

/**
 * Query the Wayback CDX API.
 *
 * Returns earliest capture (any status) and latestAlive (status 200),
 * determined with two separate queries using limit=1 and limit=-1.
 *
 * Per archive-api rules:
 * - 429 and 5xx are "unknown", not a confirmed miss.
 * - No retries on 429.
 * - Malformed JSON is "unknown".
 *
 * @param url      The original URL to look up.
 * @param options  Optional CDX parameters.
 * @param fetchFn  Injectable fetch.
 */
export async function queryCdx(
  url: string,
  options: CdxOptions = {},
  fetchFn: FetchFn = fetch,
): Promise<CdxResult> {
  const { filter, from, to } = options;

  const base = new URLSearchParams({
    output: 'json',
    url,
    fl: 'timestamp,statuscode,original',
  });
  if (filter) base.set('filter', filter);
  if (from) base.set('from', from);
  if (to) base.set('to', to);

  /** Fetch CDX with the given limit and return parsed rows, or null on error. */
  async function fetchCdx(
    limit: number,
  ): Promise<Array<[string, string, string]> | null> {
    const params = new URLSearchParams(base);
    params.set('limit', String(limit));
    const apiUrl = `${CDX_URL}?${params.toString()}`;

    let res: Response;
    try {
      res = await fetchFn(apiUrl, { headers: { 'User-Agent': USER_AGENT } });
    } catch {
      return null;
    }

    if (res.status === 429 || res.status >= 500) return null;
    if (!res.ok) return null;

    let raw: unknown;
    try {
      raw = await res.json();
    } catch {
      return null;
    }

    if (!Array.isArray(raw)) return null;

    // First row is field names when rows are present; skip it.
    const rows = raw.slice(1) as Array<unknown>;
    return rows
      .filter(
        (r): r is [string, string, string] =>
          Array.isArray(r) && r.length >= 3,
      )
      .map((r) => [String(r[0]), String(r[1]), String(r[2])]);
  }

  function rowToSnapshot(row: [string, string, string]): Snapshot {
    const [timestamp, statuscode, original] = row;
    return {
      url: replayUrl(timestamp, original),
      timestamp,
      statusCode: parseInt(statuscode, 10) || 0,
    };
  }

  // Fetch earliest (limit=1, chronological order) and latest 200 (limit=-1)
  // We need three queries:
  //   1. limit=1              → earliest any status
  //   2. limit=-1 filter=200  → latest 200
  //   3. limit=-1 (no filter) → latest any (for latestAlive fallback not needed here,
  //                              but we still need "all" so fetch a reasonable window)

  // For the "all" field: fetch up to 500 rows in chronological order
  const allRows = await fetchCdx(500);
  const earliestRow =
    allRows && allRows.length > 0 ? allRows[0] : null;

  // Latest alive: use limit=-1 with the status filter
  const latestAliveParams = new URLSearchParams(base);
  latestAliveParams.set('filter', 'statuscode:200');
  latestAliveParams.set('limit', '-1');
  const latestAliveUrl = `${CDX_URL}?${latestAliveParams.toString()}`;

  let latestAliveRow: [string, string, string] | null = null;
  try {
    const r = await fetchFn(latestAliveUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (r.ok && r.status !== 429 && r.status < 500) {
      const raw = await r.json() as unknown;
      if (Array.isArray(raw)) {
        const rows = (raw.slice(1) as Array<unknown>).filter(
          (row): row is [string, string, string] =>
            Array.isArray(row) && row.length >= 3,
        );
        if (rows.length > 0) {
          latestAliveRow = [String(rows[0][0]), String(rows[0][1]), String(rows[0][2])];
        }
      }
    }
  } catch {
    // treat as unknown
  }

  const all = (allRows ?? []).map(rowToSnapshot);
  const earliest = earliestRow ? rowToSnapshot(earliestRow) : undefined;
  const latestAlive = latestAliveRow ? rowToSnapshot(latestAliveRow) : undefined;

  return { earliest, latestAlive, all };
}
