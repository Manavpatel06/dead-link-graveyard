'use client';

import { useState } from 'react';
import type { LinkResult } from '@/lib/types';
import CopyButton from './CopyButton';
import MotionWrapper from './MotionWrapper';
import { getStoneAttrs, stonePath, urlHash } from './stoneShape';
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

/** Truncate a string to `max` characters with an ellipsis. */
function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + '…';
}

/**
 * Split a URL into its host and path+query portion for display.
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
 * Wisp path: a thin vertical S-curve rising from above the stone cap.
 * cx = horizontal centre, topY = top of the stone cap.
 * The curl rises ~60 viewBox units above the cap.
 */
function wispPath(cx: number, topY: number): string {
  const start = topY - 4;
  const end   = topY - 64;
  const mid   = topY - 34;
  return [
    `M ${cx} ${start}`,
    `Q ${cx - 10} ${mid - 10} ${cx} ${mid}`,
    `Q ${cx + 10} ${mid + 10} ${cx} ${end}`,
  ].join(' ');
}

/**
 * Tombstone — an SVG headstone with the full inscription carved into the
 * stone face. All text lives inside the SVG viewBox so it sits on the stone.
 *
 * Actions (open archived copy, copy archive link) are DOM elements below
 * the stone — they must be operable and unclipped.
 *
 * The SVG is NOT aria-hidden: it contains the visible text that must be
 * readable. The article carries the accessible label; SVG text is
 * aria-hidden since it duplicates the article's aria-label.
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
  const { shape, widthPx, heightPx, capBottomY, leanDeg, lichenPatches } = attrs;
  const pathData = stonePath(shape, widthPx, heightPx, isLost);
  const viewBox = attrs.viewBox;

  // Accessible label — full URL for screen readers
  const statusWord = isLost ? 'Lost' : risen ? 'Resurrected' : 'Dead';
  const ariaLabel = [
    `${statusWord} link: ${result.url}.`,
    `Cause: ${cause}.`,
    firstSeen ? `First seen ${formatYear(firstSeen)}.` : '',
    lastSeenAlive ? `Last seen alive ${formatYear(lastSeenAlive)}.` : '',
    isLost ? 'No archive copy found.' : '',
    degraded ? 'Best available copy — may not show the page.' : '',
  ].filter(Boolean).join(' ');

  // ── Inscription layout (all in SVG viewBox coordinates) ─────────────────
  // Text starts at capBottomY + 14, 11px line height, centred at widthPx/2.
  const cx       = widthPx / 2;
  const lineH    = 14;           // SVG units between baselines
  const textX    = cx;
  let   y        = capBottomY + 18;

  // HOST — small caps style via font-variant in SVG (letter-spacing instead)
  const hostLine = truncate(host, 14);
  const hostY    = y; y += lineH + 2;

  // Anchor text — only when different from URL and there is room
  const hasAnchor = displayText !== result.url && displayText.length > 0;
  const anchorLine = hasAnchor ? truncate(displayText, 16) : null;
  const anchorY    = hasAnchor ? (y) : 0; if (hasAnchor) y += lineH;

  // Path — truncate to fit
  const pathLine = path ? truncate(path, 18) : null;
  const pathY    = path ? y : 0; if (path) y += lineH;

  // Spacer
  y += 4;

  // Cause — Oxblood
  const causeLines: string[] = [];
  if (cause.length <= 20) {
    causeLines.push(cause);
  } else {
    // Split at first space after char 10
    const split = cause.indexOf(' ', 10);
    causeLines.push(cause.slice(0, split > 0 ? split : 20));
    causeLines.push(cause.slice(split > 0 ? split + 1 : 20));
  }
  const causeStartY = y;
  y += lineH * causeLines.length + 2;

  // Dates
  const dateY = y; y += lineH;
  const hasDate = !!(firstSeen ?? lastSeenAlive);
  const dateLine = hasDate
    ? [
        firstSeen ? `First seen ${formatYear(firstSeen)}` : '',
        lastSeenAlive ? `Last ${formatYear(lastSeenAlive)}` : '',
      ].filter(Boolean).join('  ')
    : isLost
    ? 'No archive copy'
    : '';

  // Degraded notice
  const degradedY = y; y += lineH;

  // Wisp: a thin S-curve rising from just above the stone apex (y ≈ 0 for all shapes)
  // into the -70 viewBox headroom. Centred on the stone at cx=55.
  // The curve rises ~60 units, clearly visible but not bold.
  const wispCx   = widthPx / 2;   // 55 — stone horizontal centre
  const wispTopY = -5;             // just above the highest point of any stone shape

  return (
    <MotionWrapper animation="riseIn">
      <article
        className={styles.stoneItem}
        aria-label={ariaLabel}
      >
        {/*
          Full SVG stone — shape + inscription in one element.
          aria-hidden because the article carries the accessible label.
          overflow:visible so the wisp curl above the cap is not clipped.
        */}
        <svg
          className={styles.stoneSvg}
          viewBox={viewBox}
          width="100%"
          aria-hidden="true"
          style={{
            transform: leanDeg !== 0 ? `rotate(${leanDeg}deg)` : undefined,
            transformOrigin: 'bottom center',
          }}
        >
          {/* Stone body — slightly darker slate fill, Slate stroke */}
          <path d={pathData} fill="#19302b" stroke="#8A9A94" strokeWidth="1" />

          {/* ── Lichen patches — Lichen colour, irregular ellipses near base ── */}
          {lichenPatches.map((p, i) => {
            // Derive opacity from the URL hash, not from index position, so
            // the values are stable per stone and don't cycle in a visible pattern.
            const opacityBase = 0.15 + ((urlHash(result.url) >>> (i * 3)) & 0x07) * 0.025;
            return (
              <ellipse
                key={i}
                cx={p.cx}
                cy={p.cy}
                rx={p.rx}
                ry={p.ry}
                fill="#C9C46B"
                opacity={opacityBase}
                transform={`rotate(${p.rotate} ${p.cx} ${p.cy})`}
              />
            );
          })}

          {/* ── Wisp curl — only when resurrectable or risen ── */}
          {hasSnapshot && (
            <path
              d={wispPath(wispCx, wispTopY)}
              stroke="#7FE3D0"
              strokeWidth="1.5"
              fill="none"
              opacity={risen ? '0.75' : '0.38'}
              strokeLinecap="round"
              className={risen ? styles.wispLift : undefined}
            />
          )}

          {/* ── Inscription text ─────────────────────────────────────────── */}
          {/* Host — Bone, small-caps feel via letter-spacing */}
          <text
            x={textX}
            y={hostY}
            textAnchor="middle"
            fontFamily="'IM Fell English', Georgia, serif"
            fontSize="10"
            letterSpacing="0.8"
            fill="#E9E4D4"
            fontWeight="400"
          >
            {hostLine}
          </text>

          {/* Anchor text — if present */}
          {anchorLine && (
            <text
              x={textX}
              y={anchorY}
              textAnchor="middle"
              fontFamily="'Atkinson Hyperlegible', system-ui, sans-serif"
              fontSize="8"
              fill="#8A9A94"
            >
              {anchorLine}
            </text>
          )}

          {/* Path portion */}
          {pathLine && (
            <text
              x={textX}
              y={pathY}
              textAnchor="middle"
              fontFamily="'Atkinson Hyperlegible', system-ui, sans-serif"
              fontSize="8"
              fill="#8A9A94"
            >
              {pathLine}
            </text>
          )}

          {/* Cause of death — Oxblood, struck through when risen */}
          {causeLines.map((line, i) => (
            <text
              key={i}
              x={textX}
              y={causeStartY + i * lineH}
              textAnchor="middle"
              fontFamily="'Atkinson Hyperlegible', system-ui, sans-serif"
              fontSize="8.5"
              fill="#9E3B2F"
              textDecoration={risen ? 'line-through' : undefined}
              opacity={risen ? '0.6' : '1'}
            >
              {line}
            </text>
          ))}

          {/* Dates — quiet Slate */}
          {dateLine && (
            <text
              x={textX}
              y={dateY}
              textAnchor="middle"
              fontFamily="'Atkinson Hyperlegible', system-ui, sans-serif"
              fontSize="7.5"
              fill="#8A9A94"
            >
              {dateLine}
            </text>
          )}

          {/* Degraded notice */}
          {degraded && (
            <text
              x={textX}
              y={degradedY}
              textAnchor="middle"
              fontFamily="'Atkinson Hyperlegible', system-ui, sans-serif"
              fontSize="7"
              fill="#E9E4D4"
              fontStyle="italic"
            >
              Best available
            </text>
          )}
        </svg>

        {/* Actions — real DOM below the stone, full container width, never clipped */}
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
              label="Copy link"
              ariaLabel={`Copy archive link for ${host}`}
            />
          </div>
        )}
        {/* Visually-hidden DOM text for lost state — real text for screen readers and tests */}
        {isLost && (
          <span className={styles.lostNotice}>
            Lost — no archive copy found
          </span>
        )}
      </article>
    </MotionWrapper>
  );
}
