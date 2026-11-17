import type { SnapshotSelection, Snapshot } from '../types';
import { queryAvailability } from './availability';
import { queryCdx } from './cdx';

type AvailFn = typeof queryAvailability;
type CdxFn = typeof queryCdx;

export interface SelectOptions {
  availFn?: AvailFn;
  cdxFn?: CdxFn;
}

/**
 * Back-off and retry helper.
 *
 * Per archive-api rules: no retries on 429. Only retry on 5xx / network errors.
 * We detect "retryable" by checking if the result came back as ok:false with a
 * server-error or network-error reason.
 *
 * The design calls for exponential back-off (1s, 2s) up to 2 retries on 5xx,
 * but the workspace rule says NO retries on 429.
 */
async function withBackoff<T>(
  fn: () => Promise<T>,
  isRetryable: (result: T) => boolean,
  delays: number[],
  sleepFn: (ms: number) => Promise<void>,
): Promise<T> {
  let result = await fn();
  for (const delay of delays) {
    if (!isRetryable(result)) break;
    await sleepFn(delay);
    result = await fn();
  }
  return result;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type AvailResult = Awaited<ReturnType<AvailFn>>;

function availIsRetryable(r: AvailResult): boolean {
  if (r.ok) return false;
  // Only retry on server errors, not on 429 or missing snapshots
  return r.reason.startsWith('server error');
}

function cdxIsRetryable(_r: unknown): boolean {
  // CDX returns empty result on error; we can't distinguish 429 from 5xx
  // at this layer without changing the API, so we use a flag approach.
  // For now: CDX never retries (the workspace rule says no retry on 429,
  // and we can't tell them apart in the current CdxResult shape).
  return false;
}

/**
 * Select the best Wayback snapshot for a dead URL.
 *
 * Algorithm (from design.md §6, with workspace rule overrides):
 * 1. Query availability API; if status 200 snapshot found, treat as candidate.
 * 2. Query CDX with filter=statuscode:200 (limit=-1) → definitive `default`.
 * 3. If CDX latestAlive exists, use it (CDX is more reliable than availability).
 * 4. If no 200 snapshot: query CDX without filter → any snapshot.
 * 5. If still nothing: return { found: false }.
 * 6. If pageDate provided: query CDX near that date; set nearDate if differs.
 *
 * Back-off: 1s, 2s on 5xx (not on 429 — per workspace rule).
 */
export async function selectSnapshot(
  url: string,
  pageDate?: Date,
  options: SelectOptions = {},
  sleepFn: (ms: number) => Promise<void> = defaultSleep,
): Promise<SnapshotSelection> {
  const availFn = options.availFn ?? queryAvailability;
  const cdxFn = options.cdxFn ?? queryCdx;

  // Step 1 + 2: CDX for latest 200 snapshot (with back-off on 5xx only)
  const cdxAlive = await withBackoff(
    () => cdxFn(url, { filter: 'statuscode:200', limit: -1 }),
    cdxIsRetryable,
    [1000, 2000],
    sleepFn,
  );

  let defaultSnapshot: Snapshot | undefined = cdxAlive.latestAlive;

  // Step 1: If CDX had no 200 result, try availability API
  if (!defaultSnapshot) {
    const avail = await withBackoff(
      () => availFn(url),
      availIsRetryable,
      [1000, 2000],
      sleepFn,
    );
    if (avail.ok && avail.snapshot.statusCode === 200) {
      defaultSnapshot = avail.snapshot;
    }
  }

  // Step 4: Fallback — CDX without filter (any snapshot)
  if (!defaultSnapshot) {
    const cdxAny = await withBackoff(
      () => cdxFn(url, { limit: -1 }),
      cdxIsRetryable,
      [1000, 2000],
      sleepFn,
    );
    // Take latest (last in all), or earliest, as best-effort
    const anySnap =
      cdxAny.all.length > 0
        ? cdxAny.all[cdxAny.all.length - 1]
        : cdxAny.earliest;
    if (anySnap) {
      defaultSnapshot = anySnap;
    }
  }

  // Step 5: Nothing found
  if (!defaultSnapshot) {
    return { found: false };
  }

  // Step 6: Near-date snapshot
  let nearDate: Snapshot | undefined;
  if (pageDate) {
    const dateStr = pageDate.toISOString().slice(0, 10).replace(/-/g, '');
    const cdxNear = await withBackoff(
      () => cdxFn(url, { from: dateStr, to: dateStr }),
      cdxIsRetryable,
      [1000, 2000],
      sleepFn,
    );
    // Pick the snapshot nearest to pageDate by timestamp distance
    if (cdxNear.all.length > 0) {
      const pageDateTs = pageDate.getTime();
      const nearest = cdxNear.all.reduce((best, snap) => {
        const snapTs = parseTimestamp(snap.timestamp);
        const bestTs = parseTimestamp(best.timestamp);
        return Math.abs(snapTs - pageDateTs) < Math.abs(bestTs - pageDateTs)
          ? snap
          : best;
      });
      if (nearest.timestamp !== defaultSnapshot.timestamp) {
        nearDate = nearest;
      }
    }
  }

  return { found: true, default: defaultSnapshot, ...(nearDate ? { nearDate } : {}) };
}

/** Parse a 14-digit CDX timestamp to a JS epoch millisecond value. */
function parseTimestamp(ts: string): number {
  if (ts.length < 8) return 0;
  const year = parseInt(ts.slice(0, 4), 10);
  const month = parseInt(ts.slice(4, 6), 10) - 1;
  const day = parseInt(ts.slice(6, 8), 10);
  const hour = parseInt(ts.slice(8, 10) || '0', 10);
  const min = parseInt(ts.slice(10, 12) || '0', 10);
  const sec = parseInt(ts.slice(12, 14) || '0', 10);
  return Date.UTC(year, month, day, hour, min, sec);
}
