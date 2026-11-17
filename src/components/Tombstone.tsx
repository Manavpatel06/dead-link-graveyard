'use client';

import { useState } from 'react';
import type { LinkResult } from '@/lib/types';
import CopyButton from './CopyButton';
import MotionWrapper from './MotionWrapper';
import styles from './Tombstone.module.css';

type DeadOrTimeout = Extract<LinkResult, { type: 'dead' | 'timeout' }>;

interface TombstoneProps {
  result: DeadOrTimeout;
}

function formatYear(iso?: string): string {
  if (!iso) return '?';
  return iso.slice(0, 4);
}

/**
 * Tombstone card for dead or timed-out links.
 * Shows link name, host, cause of death, archive dates,
 * and resurrection controls when a snapshot is available.
 */
export default function Tombstone({ result }: TombstoneProps) {
  const [risen, setRisen] = useState(false);

  const display = result.text ?? result.url;
  let host = '';
  try {
    host = new URL(result.url).hostname;
  } catch {
    host = result.url;
  }

  const cause = result.type === 'dead' ? result.cause : 'Timed out';
  const firstSeen = result.type === 'dead' ? result.firstSeen : undefined;
  const lastSeenAlive = result.type === 'dead' ? result.lastSeenAlive : undefined;

  const hasSnapshot = result.snapshot.found;
  const archiveUrl = hasSnapshot ? result.snapshot.default.url : undefined;
  const degraded = hasSnapshot && result.snapshot.degraded === true;

  const isLost = !hasSnapshot;

  return (
    <MotionWrapper animation="riseIn">
      <article
        className={`${styles.stone} ${risen ? styles.risen : ''} ${isLost ? styles.lost : ''}`}
        aria-label={`Dead link: ${display}`}
      >
        {/* Cause chip + name */}
        <div className={styles.header}>
          <div>
            <div className={styles.name}>{display}</div>
            <div className={styles.host}>{host}</div>
          </div>
          <span className={styles.cause} aria-label={`Cause of death: ${cause}`}>
            <span aria-hidden="true">✝</span> {cause}
          </span>
        </div>

        {/* Archive dates */}
        {(firstSeen ?? lastSeenAlive) ? (
          <div className={styles.dates}>
            {firstSeen && (
              <span>
                <span className={styles.dateLabel}>First seen </span>
                <span className={styles.dateValue}>{formatYear(firstSeen)}</span>
              </span>
            )}
            {lastSeenAlive && (
              <span>
                <span className={styles.dateLabel}>Last seen alive </span>
                <span className={styles.dateValue}>{formatYear(lastSeenAlive)}</span>
              </span>
            )}
          </div>
        ) : isLost ? (
          <div className={styles.noCapture}>Lost — no archive copy found</div>
        ) : null}

        {/* Degraded warning */}
        {degraded && (
          <div className={styles.degradedBanner} role="note">
            Best available — may not show the page (not a confirmed 200 response)
          </div>
        )}

        {/* Actions */}
        {hasSnapshot && archiveUrl && (
          <div className={styles.actions}>
            <a
              href={archiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.resurrectBtn}
              onClick={() => setRisen(true)}
              aria-label={`Resurrect: open archived copy of ${display}`}
            >
              <span aria-hidden="true">↑</span>
              Resurrect
            </a>
            <CopyButton
              text={archiveUrl}
              label={`Copy archive link for ${display}`}
            />
            {risen && (
              <span className={styles.risenLabel} aria-live="polite">
                ✦ Risen
              </span>
            )}
          </div>
        )}
      </article>
    </MotionWrapper>
  );
}
