'use client';

import { useState } from 'react';
import type { LinkResult } from '@/lib/types';
import CopyButton from './CopyButton';
import MotionWrapper from './MotionWrapper';
import { getStoneAttrs, stonePath } from './stoneShape';
import styles from './Tombstone.module.css';

type DeadOrTimeout = Extract<LinkResult, { type: 'dead' | 'timeout' }>;

interface TombstoneProps {
  result: DeadOrTimeout;
}

function formatYear(iso?: string): string {
  if (!iso) return '?';
  return iso.slice(0, 4);
}

function firstSeenYear(iso?: string): number | undefined {
  if (!iso) return undefined;
  const y = parseInt(iso.slice(0, 4), 10);
  return isNaN(y) ? undefined : y;
}

/**
 * Tombstone — an SVG headstone shape (arched / shouldered / obelisk) derived
 * from the URL hash, with lichen spots, lean, and broken top for lost links.
 * Text lives as real DOM text beneath the SVG for screen readers and copy-paste.
 */
export default function Tombstone({ result }: TombstoneProps) {
  const [risen, setRisen] = useState(false);

  const display = result.text ?? result.url;
  let host = '';
  try { host = new URL(result.url).hostname; } catch { host = result.url; }

  const cause = result.type === 'dead' ? result.cause : 'Timed out';
  const firstSeen   = result.type === 'dead' ? result.firstSeen   : undefined;
  const lastSeenAlive = result.type === 'dead' ? result.lastSeenAlive : undefined;

  const hasSnapshot = result.snapshot.found;
  const archiveUrl  = hasSnapshot ? result.snapshot.default.url : undefined;
  const degraded    = hasSnapshot && result.snapshot.degraded === true;
  const isLost      = !hasSnapshot;

  const yr    = firstSeenYear(firstSeen);
  const attrs = getStoneAttrs(result.url, yr);
  const { shape, widthPx, heightPx, leanDeg, lichenPositions } = attrs;
  const path  = stonePath(shape, widthPx, heightPx, isLost);

  // Wisp position: beside the stone (not risen) or above cap (risen)
  const wispY = risen ? -10 : heightPx - 20;

  return (
    <MotionWrapper animation="riseIn">
      <article
        className={styles.stoneItem}
        aria-label={`${isLost ? 'Lost' : hasSnapshot ? 'Resurrected' : 'Dead'} link: ${display}`}
        style={{ width: `${widthPx + 2}px` }}
      >
        {/* SVG stone shape */}
        <svg
          className={styles.stoneSvg}
          viewBox={`0 0 ${widthPx} ${heightPx}`}
          width={widthPx}
          height={heightPx}
          aria-hidden="true"
          style={{
            transform: leanDeg !== 0 ? `rotate(${leanDeg}deg)` : undefined,
            transformOrigin: 'bottom center',
            overflow: 'visible',
          }}
        >
          {/* Stone body */}
          <path d={path} fill="#1c2e28" stroke="#2a3e36" strokeWidth="1.5" />

          {/* Lichen spots — Lichen colour, age-derived */}
          {lichenPositions.map((pos, i) => (
            <circle
              key={i}
              cx={pos.cx}
              cy={pos.cy}
              r={3}
              fill="#C9C46B"
              opacity="0.6"
            />
          ))}

          {/* Wisp — Wisp colour, only when resurrectable or risen */}
          {hasSnapshot && (
            <ellipse
              cx={widthPx - 8}
              cy={wispY}
              rx={6}
              ry={4}
              fill="#7FE3D0"
              opacity="0.85"
              className={risen ? styles.wispLift : undefined}
            />
          )}
        </svg>

        {/* Inscription panel — real DOM text */}
        <div className={styles.inscription}>
          {/* Screen-reader label is on the <li>; visible text below */}
          <div className={styles.stoneName} aria-hidden="true">
            {display}
          </div>

          <div className={styles.stoneHost}>{host}</div>

          <div
            className={risen ? styles.stoneCauseRisen : styles.stoneCause}
            aria-label={`Cause: ${cause}`}
          >
            {cause}
          </div>

          {(firstSeen ?? lastSeenAlive) ? (
            <div className={styles.stoneDates}>
              {firstSeen && (
                <span>First seen {formatYear(firstSeen)}</span>
              )}
              {lastSeenAlive && (
                <span>Last seen alive {formatYear(lastSeenAlive)}</span>
              )}
            </div>
          ) : isLost ? (
            <div className={styles.stoneNoCapture}>Lost — no archive copy found</div>
          ) : null}

          {degraded && (
            <div className={styles.stoneDegraded}>
              Best available — may not show the page
            </div>
          )}

          {hasSnapshot && archiveUrl && (
            <div className={styles.stoneActions}>
              <a
                href={archiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.resurrectLink}
                onClick={() => setRisen(true)}
                aria-label={`Open archived copy of ${display}`}
              >
                Open archived copy
              </a>
              <CopyButton
                text={archiveUrl}
                label={`Copy archive link for ${display}`}
              />
            </div>
          )}
        </div>
      </article>
    </MotionWrapper>
  );
}
