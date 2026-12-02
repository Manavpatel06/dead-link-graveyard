'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { LinkResult, EpitaphSummary } from '@/lib/types';
import { parseSSEBuffer } from '@/lib/stream/sseParser';
import { patchMarkdown } from '@/lib/patch/markdown';
import { patchHtml } from '@/lib/patch/html';
import Tombstone from '@/components/Tombstone';
import LinkRow from '@/components/LinkRow';
import Epitaph from '@/components/Epitaph';
import CopyButton from '@/components/CopyButton';
import styles from './graveyard.module.css';

// ── State ──────────────────────────────────────────────────────────────────

interface GraveyardState {
  status: 'idle' | 'running' | 'done' | 'error';
  total: number;
  capped: boolean;
  results: LinkResult[];
  summary: EpitaphSummary | null;
  errorMsg: string;
}

const EMPTY_SUMMARY: EpitaphSummary = {
  total: 0, alive: 0, redirected: 0, dead: 0,
  resurrected: 0, lost: 0, timedOut: 0, skipped: 0,
};

type Action =
  | { type: 'START'; total: number; capped: boolean }
  | { type: 'RESULT'; data: LinkResult }
  | { type: 'DONE'; summary: EpitaphSummary }
  | { type: 'ERROR'; msg: string };

function reducer(state: GraveyardState, action: Action): GraveyardState {
  switch (action.type) {
    case 'START':
      return { ...state, status: 'running', total: action.total, capped: action.capped };
    case 'RESULT': {
      const idx = state.results.findIndex((r) => r.url === action.data.url);
      const results = idx >= 0
        ? state.results.map((r, i) => (i === idx ? action.data : r))
        : [...state.results, action.data];
      return { ...state, results };
    }
    case 'DONE':
      return { ...state, status: 'done', summary: action.summary };
    case 'ERROR':
      return { ...state, status: 'error', errorMsg: action.msg };
    default:
      return state;
  }
}

const initialState: GraveyardState = {
  status: 'idle',
  total: 0,
  capped: false,
  results: [],
  summary: null,
  errorMsg: '',
};

// ── Submission storage ─────────────────────────────────────────────────────

const SUBMISSION_KEY = 'dlg-submission';

function readSubmission(): { type: string; input: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SUBMISSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as { type: string; input: string };
  } catch {
    return null;
  }
}

function clearSubmission(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(SUBMISSION_KEY);
  } catch { /* ignore */ }
}

// ── Hillside layout helper ──────────────────────────────────────────────────
// Distribute stones across up to 3 rows: front (row 0), middle (row 1),
// back (row 2). A new row only starts when the previous is full.
//
// Rules:
//   ≤ 4 stones  → all in front row only
//   5–8 stones  → front fills first (~60%), remainder in mid
//   > 8 stones  → front ~50%, mid ~30%, back remainder
//
// This prevents a single stone orphaned in a second row when the first row
// still has capacity.
function distributeToRows<T>(items: T[]): [T[], T[], T[]] {
  const total = items.length;
  if (total === 0) return [[], [], []];
  if (total <= 4) return [items, [], []];

  if (total <= 8) {
    const midCount   = Math.floor(total * 0.35);
    const frontCount = total - midCount;
    return [items.slice(0, frontCount), items.slice(frontCount), []];
  }

  const backCount  = Math.floor(total * 0.20);
  const midCount   = Math.floor(total * 0.30);
  const frontCount = total - backCount - midCount;
  return [
    items.slice(0, frontCount),
    items.slice(frontCount, frontCount + midCount),
    items.slice(frontCount + midCount),
  ];
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function GraveyardPage() {
  const router = useRouter();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [submission] = useState<{ type: string; input: string } | null>(readSubmission);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!submission) {
      router.replace('/');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    async function stream(s: { type: string; input: string }) {
      try {
        const res = await fetch('/api/check-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: s.type, input: s.input }),
          signal: controller.signal,
        });

        clearSubmission();

        if (!res.ok) {
          const text = await res.text();
          dispatch({ type: 'ERROR', msg: text || `HTTP ${res.status}` });
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          dispatch({ type: 'ERROR', msg: 'No response body.' });
          return;
        }

        const decoder = new TextDecoder();
        let buf = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });

          const { events, remainder } = parseSSEBuffer(buf);
          buf = remainder;

          for (const frame of events) {
            if (frame.event === 'start') {
              dispatch({ type: 'START', total: frame.payload.total, capped: frame.payload.capped });
            } else if (frame.event === 'result') {
              dispatch({ type: 'RESULT', data: frame.payload.data });
            } else if (frame.event === 'done') {
              dispatch({ type: 'DONE', summary: frame.payload.summary });
            } else if (frame.event === 'error') {
              console.warn('Link error:', frame.payload.url, frame.payload.message);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        dispatch({
          type: 'ERROR',
          msg: 'Stream connection lost. Partial results are shown below. Try digging again.',
        });
      }
    }

    void stream(submission);
    return () => { controller.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submission]);

  // ── Derived values ───────────────────────────────────────────────────────

  const { status, total, results, summary, errorMsg, capped } = state;
  const inProgress = status === 'running';
  const isDone     = status === 'done';

  const tombstones = results.filter(
    (r): r is Extract<LinkResult, { type: 'dead' | 'timeout' }> =>
      r.type === 'dead' || r.type === 'timeout',
  );

  const skippedRows = results.filter(
    (r): r is Extract<LinkResult, { type: 'skipped' }> => r.type === 'skipped',
  );

  const livingRows = results.filter(
    (r): r is Extract<LinkResult, { type: 'alive' | 'redirected' }> =>
      r.type === 'alive' || r.type === 'redirected',
  );

  const resurrectedPairs = tombstones
    .filter((r): r is typeof r & { snapshot: Extract<typeof r['snapshot'], { found: true }> } =>
      r.snapshot.found,
    )
    .map((r) => ({ url: r.url, archiveUrl: r.snapshot.default.url }));

  const copyAllText = resurrectedPairs
    .map((p) => `${p.url} → ${p.archiveUrl}`)
    .join('\n');

  const replacements = new Map(resurrectedPairs.map((p) => [p.url, p.archiveUrl]));

  const subType    = submission?.type ?? '';
  const canDownload = isDone && resurrectedPairs.length > 0 && submission !== null &&
    (subType === 'markdown' || subType === 'html');
  const docLabel   = subType === 'markdown' ? 'Markdown' : 'HTML';

  function handleDownload() {
    if (!submission) return;
    const patched = submission.type === 'markdown'
      ? patchMarkdown(submission.input, replacements)
      : patchHtml(submission.input, replacements);
    const ext  = submission.type === 'markdown' ? 'md' : 'html';
    const blob = new Blob([patched], { type: 'text/plain;charset=utf-8' });
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(blob);
    a.download = `mended.${ext}`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const checked        = results.length;
  const displaySummary = summary ?? EMPTY_SUMMARY;

  // Update the browser tab title once results are in so the tab reads
  // "Graveyard: 42 links examined" without a page reload.
  useEffect(() => {
    if (isDone && summary !== null) {
      document.title = `Graveyard: ${summary.total} link${summary.total === 1 ? '' : 's'} examined`;
    }
    return () => {
      // Restore the default title when navigating away
      document.title = 'Dead Link Graveyard';
    };
  }, [isDone, summary]);

  // Hillside distribution
  const [frontRow, midRow, backRow] = distributeToRows(tombstones);
  // On narrow screens the row scaling is removed in CSS; we still keep
  // the row structure so the DOM order (back = highest, front = lowest) holds.

  // No dead links — good outcome state
  const allAlive = isDone && tombstones.length === 0 && livingRows.length > 0;

  // Living list open by default only when no dead links
  const livingOpen = allAlive;

  return (
    <main className={styles.page} id="main-content">
      <div className={styles.inner}>

        {/* Back link */}
        <Link href="/" className={styles.backLink} aria-label="Dig another page">
          Dig another
        </Link>

        {/* Capped notice */}
        {capped && (
          <p role="note" className={styles.cappedNote}>
            Input contained more than 200 links — only the first 200 were checked.
          </p>
        )}

        {/* Epitaph sentence — IM Fell, top of page */}
        <Epitaph
          summary={displaySummary}
          inProgress={inProgress}
          checked={checked}
          total={total}
        />

        {/* Controls: copy-all and download */}
        {isDone && resurrectedPairs.length > 0 && (
          <div className={styles.controls} role="group" aria-label="Export controls">
            <CopyButton text={copyAllText} label="Copy all fixes" />
            {canDownload && (
              <button
                type="button"
                className={styles.btnAction}
                onClick={handleDownload}
                aria-label={`Download mended ${docLabel}`}
              >
                {`Download mended ${docLabel}`}
              </button>
            )}
          </div>
        )}

        {/* Error banner */}
        {status === 'error' && (
          <div className={styles.errorBanner} role="alert">
            {errorMsg}
          </div>
        )}

        {/* aria-live region for streaming results */}
        <div
          aria-live="polite"
          aria-label="Link check results"
          aria-relevant="additions"
        >

          {/* Good outcome — no dead links */}
          {allAlive && (
            <p className={styles.allAlive}>
              Every link survived. Nothing to bury.
            </p>
          )}

          {/* No links found at all */}
          {isDone && tombstones.length === 0 && livingRows.length === 0 && skippedRows.length === 0 && (
            <p className={styles.noLinks}>No links were found in your input.</p>
          )}

          {/* Hillside — dead links as tombstones */}
          {tombstones.length > 0 && (
            <section aria-labelledby="dead-links-heading">
              <h2
                id="dead-links-heading"
                style={{
                  fontFamily: 'var(--font-atkinson), system-ui, sans-serif',
                  fontSize: '0.85rem',
                  fontWeight: 400,
                  color: 'var(--slate)',
                  marginBottom: '10px',
                }}
              >
                Dead links ({tombstones.length})
              </h2>
              <div className={styles.hillside}>
                <div className={styles.rows}>
                  {/* Rows: back (index 2) first in DOM so they're behind in stacking */}
                  {backRow.length > 0 && (
                    <div className={styles.rowGroup}>
                      <div className={styles.stoneRow} data-row="2" role="list" aria-label="Dead links, back row">
                        {backRow.map((r) => (
                          <Tombstone key={r.url} result={r} />
                        ))}
                      </div>
                      <hr className={styles.groundLine} aria-hidden="true" />
                    </div>
                  )}
                  {midRow.length > 0 && (
                    <div className={styles.rowGroup}>
                      <div className={styles.stoneRow} data-row="1" role="list" aria-label="Dead links, middle row">
                        {midRow.map((r) => (
                          <Tombstone key={r.url} result={r} />
                        ))}
                      </div>
                      <hr className={styles.groundLine} aria-hidden="true" />
                    </div>
                  )}
                  {frontRow.length > 0 && (
                    <div className={styles.rowGroup}>
                      <div className={styles.stoneRow} data-row="0" role="list" aria-label="Dead links, front row">
                        {frontRow.map((r) => (
                          <Tombstone key={r.url} result={r} />
                        ))}
                      </div>
                      <hr className={styles.groundLine} aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

        </div>

        {/* Below the hill: living and skipped, collapsed by default */}
        <div className={styles.belowHill}>
          {livingRows.length > 0 && (
            <details
              className={styles.secondarySection}
              open={livingOpen}
            >
              <summary className={styles.secondarySummary}>
                Still living ({livingRows.length})
              </summary>
              <ul className={styles.secondaryRows} role="list">
                {livingRows.map((r) => (
                  <LinkRow key={r.url} result={r} />
                ))}
              </ul>
            </details>
          )}

          {skippedRows.length > 0 && (
            <details className={styles.secondarySection}>
              <summary className={styles.secondarySummary}>
                Not checked ({skippedRows.length})
              </summary>
              <ul className={styles.secondaryRows} role="list">
                {skippedRows.map((r) => (
                  <LinkRow key={r.url} result={r} />
                ))}
              </ul>
            </details>
          )}
        </div>

      </div>
    </main>
  );
}
