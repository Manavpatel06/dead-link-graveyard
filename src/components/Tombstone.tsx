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
 * Split a URL into its host and path+query portion for display.
 * The host is the large readable name. The path is truncated in the
 * middle with an ellipsis when it would overflow.
 */
function splitUrl(raw: string): { host: string; path: string } {
  try {
    const u = new URL(raw);
    const path = u.pathname + (u.search || '') + (u.hash || '');
    return { host: u.hostname, path: path === '/' ? '' : path };
  } catch {
    return { host: raw, path: '' };
  }
}

/**
 * Tombstone — an SVG headstone shape (arched / shouldered / obelisk) derived
 * from the URL hash, with lichen spots, lean, and broken top for lost links.
 *
 * Layout:
 *   - SVG stone cap: scales to full container width via viewBox + width="100%"
 *   - Inscription panel: host (large), path (truncated), cause, dates
 *   - Action row: sits below the stone's border, never inside the carved face
 *
 * Text is real DOM text — not inside the SVG — so it is readable, copyable,
 * and accessible. The SVG is aria-hidden.
 */
export default function Tombstone({ result }: TombstoneProps) {
  const [risen, setRisen] = useState(false);

  const { host, path } = splitUrl(result.url);
  const displayText = result.text ?? result.url;

  const cause = result.type === 'dead' ? result.cause : 'Timed out';
  const firstSeen     = result.type === 'dead' ? result.firstSeen     : undefined;
  const lastSeenAlive = result.type === 'dead' ? result.lastSeenAlive : undefined;

  const hasSnapshot = result.snapshot.found;
  const archiveUrl  = hasSnapshot ? result.snapshot.default.url : undefined;
  const degraded    = hasSnapshot && result.snapshot.degraded === true;
  const isLost      = !hasSnapshot;

  const yr    = firstSeenYear(firstSeen);
  const attrs = getStoneAttrs(result.url, yr);
  const { shape, widthPx, heightPx, leanDeg, lichenPositions } = attrs;
  const path_ = stonePath(shape, widthPx, heightPx, isLost);

  // Accessible label — the full URL lives here even though the visible
  // inscription shows only host + truncated path.
  const ariaLabel = `${isLost ? 'Lost' : hasSnapshot ? 'Resurrectable' : 'Dead'} link: ${result.url}`;

  // Wisp Y position: above cap when risen, beside base when not
  const wispY = risen ? -10 : heightPx - 20;

  return (
    <MotionWrapper animation="riseIn">
      <article
        className={styles.stoneItem}
        aria-label={ariaLabel}
      >
        {/* SVG stone cap — scales to full container width */}
        <svg
          className={styles.stoneSvg}
          viewBox={`0 0 ${widthPx} ${heightPx}`}
          width="100%"
          aria-hidden="true"
          style={{
            transform: leanDeg !== 0 ? `rotate(${leanDeg}deg)` : undefined,
            transformOrigin: 'bottom center',
            overflow: 'visible',
          }}
        >
          {/* Stone body */}
          <path d={path_} fill="#1c2e28" stroke="#2a3e36" strokeWidth="1.5" />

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

          {/* Wisp — only when resurrectable or risen */}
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

        {/* Inscription panel — real DOM text, same width as the stone */}
        <div className={styles.inscription}>
          {/* Host — large, the readable name of the dead. Small caps as on a headstone. */}
          <div className={styles.stoneHost} title={result.url}>
            {host}
          </div>

          {/* Link text if different from the URL (Markdown/HTML anchor text) */}
          {displayText !== result.url && (
            <div className={styles.stoneName}>
              {displayText}
            </div>
          )}

          {/* Path — truncated in the middle with ellipsis; full URL in title */}
          {path && (
            <div
              className={styles.stonePath}
              title={result.url}
              aria-label={`Path: ${path}`}
            >
              {path}
            </div>
          )}

          {/* Cause — Oxblood, struck through when risen */}
          <div
            className={risen ? styles.stoneCauseRisen : styles.stoneCause}
            aria-label={`Cause: ${cause}`}
          >
            {cause}
          </div>

          {/* Dates */}
          {(firstSeen ?? lastSeenAlive) ? (
            <div className={styles.stoneDates}>
              {firstSeen && <span>First seen {formatYear(firstSeen)}</span>}
              {lastSeenAlive && <span>Last seen alive {formatYear(lastSeenAlive)}</span>}
            </div>
          ) : isLost ? (
            <div className={styles.stoneNoCapture}>Lost — no archive copy found</div>
          ) : null}

          {/* Degraded copy notice */}
          {degraded && (
            <div className={styles.stoneDegraded}>
              Best available — may not show the page
            </div>
          )}
        </div>

        {/* Actions — below the stone's border, never clipped by the stone face */}
        {hasSnapshot && archiveUrl && (
          <div className={styles.stoneActions}>
            <a
              href={archiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.resurrectLink}
              onClick={() => setRisen(true)}
              aria-label={`Open archived copy of ${result.url}`}
            >
              Open archived copy
            </a>
            <CopyButton
              text={archiveUrl}
              label={`Copy archive link for ${host}`}
            />
          </div>
        )}
      </article>
    </MotionWrapper>
  );
}
