import type { EpitaphSummary } from '@/lib/types';
import styles from './Epitaph.module.css';

interface EpitaphProps {
  summary: EpitaphSummary;
  inProgress: boolean;
  checked: number;
  total: number;
}

/**
 * One sentence across the top in the inscription face.
 * While streaming: running count. When done: the full epitaph.
 */
export default function Epitaph({
  summary,
  inProgress,
  checked,
  total,
}: EpitaphProps) {
  if (inProgress) {
    return (
      <div
        className={styles.epitaph}
        role="status"
        aria-live="polite"
        aria-label={`Examining links: ${checked} of ${total} done`}
      >
        <div className={styles.progress}>
          <span className={styles.dot} aria-hidden="true" />
          Examined {checked} of {total}…
        </div>
      </div>
    );
  }

  const { total: t, alive, redirected, dead, resurrected, lost, timedOut, skipped } = summary;

  // Build the epitaph sentence from parts
  const parts: React.ReactNode[] = [];

  parts.push(<span key="intro">Here lie {t} links. </span>);
  parts.push(<span key="alive">{alive} alive</span>);

  if (redirected > 0) {
    parts.push(<span key="sep-redir" aria-hidden="true">{' · '}</span>);
    parts.push(<span key="redir">{redirected} redirected</span>);
  }

  if (dead > 0) {
    parts.push(<span key="sep-dead" aria-hidden="true">{' · '}</span>);
    parts.push(
      <span key="dead" className={styles.dead}>{dead} dead</span>
    );
  }

  if (timedOut > 0) {
    parts.push(<span key="sep-to" aria-hidden="true">{' · '}</span>);
    parts.push(<span key="to">{timedOut} timed out</span>);
  }

  if (resurrected > 0) {
    parts.push(<span key="sep-risen" aria-hidden="true">{' · '}</span>);
    parts.push(
      <span key="risen" className={styles.resurrected}>{resurrected} resurrected</span>
    );
  }

  if (lost > 0) {
    parts.push(<span key="sep-lost" aria-hidden="true">{' · '}</span>);
    parts.push(
      <span key="lost" className={styles.lost}>{lost} lost for good</span>
    );
  }

  if (skipped > 0) {
    parts.push(<span key="sep-skip" aria-hidden="true">{' · '}</span>);
    parts.push(<span key="skip">{skipped} skipped</span>);
  }

  return (
    <div
      className={styles.epitaph}
      role="region"
      aria-label="Dig summary"
      aria-live="polite"
    >
      {parts}
    </div>
  );
}
