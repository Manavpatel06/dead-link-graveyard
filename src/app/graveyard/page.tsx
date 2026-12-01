'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { LinkResult, EpitaphSummary } from '@/lib/types';
import { parseSSEBuffer } from '@/lib/stream/sseParser';
import { patchMarkdown } from '@/lib/patch/markdown';
import { patchHtml } from '@/lib/patch/html';
import GraveyardScene from '@/components/GraveyardScene';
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

// ── Submission storage key ─────────────────────────────────────────────────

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
  } catch {
    // ignore
  }
}

// ── Page ──────────────────────────────────────────────────────────────────

export default function GraveyardPage() {
  const router = useRouter();
  const [state, dispatch] = useReducer(reducer, initialState);
  // Read from sessionStorage once (useState initializer only runs on first render).
  // We do NOT delete the key here — only after fetch begins — so a hard refresh
  // can still re-read it.  Under React Strict Mode the initializer may run twice
  // in dev, but reads without side-effects are safe.
  const [submission] = useState<{ type: string; input: string } | null>(readSubmission);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!submission) {
      // Nothing to work with — send the user back to the home page.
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

        // Request sent successfully — safe to clear the stored submission now.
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

          // ── Bug fix: use parseSSEBuffer which returns the event name from the
          //    SSE `event:` line, not from a field inside the JSON payload.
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
          msg: 'Stream connection lost. Partial results are shown below.',
        });
      }
    }

    void stream(submission);

    return () => {
      controller.abort();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submission]); // submission is set once from sessionStorage; re-run if it changes

  // ── Derived values ───────────────────────────────────────────────────────

  const { status, total, results, summary, errorMsg, capped } = state;
  const inProgress = status === 'running';
  const isDone = status === 'done';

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

  const subType = submission?.type ?? '';
  const canDownload =
    isDone &&
    resurrectedPairs.length > 0 &&
    submission !== null &&
    (subType === 'markdown' || subType === 'html');

  const docLabel = subType === 'markdown' ? 'Markdown' : 'HTML';

  function handleDownload() {
    if (!submission) return;
    const patched =
      submission.type === 'markdown'
        ? patchMarkdown(submission.input, replacements)
        : patchHtml(submission.input, replacements);
    const ext = submission.type === 'markdown' ? 'md' : 'html';
    const blob = new Blob([patched], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mended.${ext}`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const checked = results.length;
  const displaySummary = summary ?? EMPTY_SUMMARY;

  return (
    <>
      <GraveyardScene />
      <main className={styles.page} id="main-content">
        <div className={styles.inner}>

          {/* Page header */}
          <header className={styles.pageHeader}>
            <h1 className={styles.pageTitle}>The Graveyard</h1>
            <Link href="/" className={styles.backLink} aria-label="Dig another page">
              ← Dig another
            </Link>
          </header>

          {/* Capped notice */}
          {capped && (
            <div role="note" style={{ color: 'var(--amber)', fontSize: '0.85rem' }}>
              Input contained more than 200 links — only the first 200 were checked.
            </div>
          )}

          {/* Epitaph / progress */}
          <Epitaph
            summary={displaySummary}
            inProgress={inProgress}
            checked={checked}
            total={total}
          />

          {/* Controls: copy-all and download */}
          {isDone && resurrectedPairs.length > 0 && (
            <div className={styles.controls} role="group" aria-label="Export controls">
              <CopyButton
                text={copyAllText}
                label="Copy all fixes"
              />
              {canDownload && (
                <button
                  type="button"
                  className={styles.btnDownload}
                  onClick={handleDownload}
                  aria-label={`Download mended ${docLabel}`}
                >
                  <span aria-hidden="true">↓</span>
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

          {/* Results — aria-live region */}
          <div
            aria-live="polite"
            aria-label="Link check results"
            aria-relevant="additions"
          >
            {/* Tombstones */}
            {tombstones.length > 0 && (
              <section
                role="region"
                aria-label={`Dead links — ${tombstones.length} tombstone${tombstones.length !== 1 ? 's' : ''}`}
              >
                <div className={styles.sectionHeading}>
                  Dead links ({tombstones.length})
                </div>
                <div className={styles.tombstoneList}>
                  {tombstones.map((r) => (
                    <Tombstone key={r.url} result={r} />
                  ))}
                </div>
              </section>
            )}

            {/* Alive / redirected */}
            {livingRows.length > 0 && (
              <section
                role="region"
                aria-label={`Still among the living — ${livingRows.length} link${livingRows.length !== 1 ? 's' : ''}`}
                style={{ marginTop: tombstones.length > 0 ? 24 : 0 }}
              >
                <details className={styles.aliveSection}>
                  <summary className={styles.aliveSummary}>
                    Still among the living ({livingRows.length})
                  </summary>
                  <div className={styles.aliveRows} role="list">
                    {livingRows.map((r) => (
                      <LinkRow key={r.url} result={r} />
                    ))}
                  </div>
                </details>
              </section>
            )}

            {/* Skipped links — quiet separate list */}
            {skippedRows.length > 0 && (
              <section
                role="region"
                aria-label={`Not checked — ${skippedRows.length} link${skippedRows.length !== 1 ? 's' : ''}`}
                style={{ marginTop: (tombstones.length > 0 || livingRows.length > 0) ? 24 : 0 }}
              >
                <details className={styles.aliveSection}>
                  <summary className={styles.aliveSummary}>
                    Not checked ({skippedRows.length})
                  </summary>
                  <div className={styles.aliveRows} role="list">
                    {skippedRows.map((r) => (
                      <LinkRow key={r.url} result={r} />
                    ))}
                  </div>
                </details>
              </section>
            )}

            {/* Empty states */}
            {isDone && tombstones.length === 0 && livingRows.length === 0 && skippedRows.length === 0 && (
              <p className={styles.empty}>No links found in your input.</p>
            )}

            {isDone && tombstones.length === 0 && livingRows.length > 0 && (
              <p className={styles.empty} style={{ marginTop: 12 }}>
                All links are alive — nothing to bury.
              </p>
            )}
          </div>

        </div>
      </main>
    </>
  );
}
