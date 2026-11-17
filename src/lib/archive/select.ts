import type { SnapshotSelection, Snapshot, CdxResult } from '../types';
import { queryAvailability } from './availability';
import { queryCdx } from './cdx';

type AvailFn = typeof queryAvailability;
type CdxFn = typeof queryCdx;

export interface SelectOptions {
  availFn?: AvailFn;
  cdxFn?: CdxFn;
}

export interface SnapshotWithDates {
  selection: SnapshotSelection;
  firstSeen?: string;    // ISO date (YYYY-MM-DD) of earliest capture
  lastSeenAlive?: string; // ISO date (YYYY-MM-DD) of latest 200 capture
}

/**
 * Back-off and retry helper.
 *
 * Per archive-api rules: no retries on 429. Only retry on 5xx / network errors.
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
  // CDX never retries — we can't distinguish 429 from 5xx in current CdxResult shape
  return false;
}

/** Convert a 14-digit CDX timestamp to an ISO date string (YYYY-MM-DD). */
function timestampToIso(ts: string): string {
  if (ts.length < 8) return ts;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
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

/**
 * Returns true if the snapshot status code is a 4xx or 5xx.
 * Such snapshots are never offered as the primary default.
 */
function isErrorStatus(statusCode: number): boolean {
  return statusCode >= 400;
}

/**
 * Select the best Wayback snapshot for a dead URL, and collect firstSeen /
 * lastSeenAlive dates for the tombstone.
 *
 * Rules (from smoke-test fixes, Phase 3b):
 *
 * 1. Default snapshot MUST be the latest capture that returned HTTP 200.
 * 2. 4xx/5xx captures are NEVER offered as the default.
 * 3. If no 200 capture exists, fall back to the latest non-4xx/5xx capture
 *    (e.g. a 301 or 302). Set degraded: true on the result and include the
 *    actual status so the UI can label it "best available, may not show the page".
 * 4. If the only captures are 4xx/5xx (or there are none), return { found: false }.
 * 5. firstSeen: timestamp of the earliest capture (any status).
 * 6. lastSeenAlive: timestamp of the latest capture with status 200.
 * 7. If pageDate provided: surface a nearDate snapshot if it differs from default.
 *
 * Back-off: 1s, 2s on 5xx (not on 429 — per workspace rule).
 */
export async function selectSnapshot(
  url: string,
  pageDate?: Date,
  options: SelectOptions = {},
  sleepFn: (ms: number) => Promise<void> = defaultSleep,
): Promise<SnapshotWithDates> {
  const availFn = options.availFn ?? queryAvailability;
  const cdxFn = options.cdxFn ?? queryCdx;

  // ── Step 1: CDX for latest 200 snapshot ─────────────────────────────────
  const cdxAlive = await withBackoff(
    () => cdxFn(url, { filter: 'statuscode:200', limit: -1 }),
    cdxIsRetryable,
    [1000, 2000],
    sleepFn,
  );

  let defaultSnapshot: Snapshot | undefined = cdxAlive.latestAlive;
  let degraded = false;

  // ── Step 2: If CDX had no 200 result, try availability API ──────────────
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

  // ── Step 3: Fallback — CDX without filter, exclude 4xx/5xx ───────────────
  if (!defaultSnapshot) {
    const cdxAny = await withBackoff(
      () => cdxFn(url, { limit: -1 }),
      cdxIsRetryable,
      [1000, 2000],
      sleepFn,
    );
    // Take latest non-error snapshot from `all` list
    const candidateSnaps = cdxAny.all.filter((s) => !isErrorStatus(s.statusCode));
    if (candidateSnaps.length > 0) {
      // `all` is in chronological order; take the last one
      defaultSnapshot = candidateSnaps[candidateSnaps.length - 1];
      degraded = true;
    } else if (cdxAny.earliest && !isErrorStatus(cdxAny.earliest.statusCode)) {
      defaultSnapshot = cdxAny.earliest;
      degraded = true;
    }
    // If only 4xx/5xx captures exist, defaultSnapshot stays undefined → found: false
  }

  // ── Step 4: Nothing usable found ─────────────────────────────────────────
  if (!defaultSnapshot) {
    // Collect dates even when no usable snapshot found
    const dates = await collectDates(url, cdxAlive, cdxFn, sleepFn);
    return {
      selection: { found: false },
      ...dates,
    };
  }

  // ── Step 5: Near-date snapshot ────────────────────────────────────────────
  let nearDate: Snapshot | undefined;
  if (pageDate) {
    const dateStr = pageDate.toISOString().slice(0, 10).replace(/-/g, '');
    const cdxNear = await withBackoff(
      () => cdxFn(url, { from: dateStr, to: dateStr }),
      cdxIsRetryable,
      [1000, 2000],
      sleepFn,
    );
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

  // ── Step 6: Collect firstSeen / lastSeenAlive dates ───────────────────────
  const dates = await collectDates(url, cdxAlive, cdxFn, sleepFn);

  const selection: SnapshotSelection = {
    found: true,
    default: defaultSnapshot,
    ...(nearDate ? { nearDate } : {}),
    ...(degraded ? { degraded: true } : {}),
  };

  return { selection, ...dates };
}

/**
 * Query CDX to populate firstSeen and lastSeenAlive dates for a tombstone.
 * Uses cdxAlive (which was already fetched) for lastSeenAlive, then fetches
 * the earliest capture (any status) for firstSeen.
 */
async function collectDates(
  url: string,
  cdxAlive: CdxResult,
  cdxFn: CdxFn,
  sleepFn: (ms: number) => Promise<void>,
): Promise<{ firstSeen?: string; lastSeenAlive?: string }> {
  // lastSeenAlive: latest 200 capture timestamp from cdxAlive
  const lastSeenAlive = cdxAlive.latestAlive
    ? timestampToIso(cdxAlive.latestAlive.timestamp)
    : undefined;

  // firstSeen: earliest capture of any status
  let firstSeen: string | undefined;
  if (cdxAlive.earliest) {
    firstSeen = timestampToIso(cdxAlive.earliest.timestamp);
  } else {
    // cdxAlive was filtered to status:200, so it may not have earliest if no 200 rows
    // Fetch the true earliest capture (any status)
    const cdxEarliest = await withBackoff(
      () => cdxFn(url, { limit: 1 }),
      cdxIsRetryable,
      [1000, 2000],
      sleepFn,
    );
    if (cdxEarliest.earliest) {
      firstSeen = timestampToIso(cdxEarliest.earliest.timestamp);
    }
  }

  return {
    ...(firstSeen ? { firstSeen } : {}),
    ...(lastSeenAlive ? { lastSeenAlive } : {}),
  };
}
