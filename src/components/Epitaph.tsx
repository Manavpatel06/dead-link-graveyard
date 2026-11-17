import type { EpitaphSummary } from '@/lib/types';
import styles from './Epitaph.module.css';

interface EpitaphProps {
  summary: EpitaphSummary;
  inProgress: boolean;
  checked: number;
  total: number;
}

/**
 * Summary line shown above the graveyard.
 * While in progress: live counter. When done: full epitaph.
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
          <span className={styles.spinner} aria-hidden="true" />
          Examined {checked} of {total}…
        </div>
      </div>
    );
  }

  const { total: t, alive, redirected, dead, resurrected, lost, timedOut, skipped } = summary;

  return (
    <div
      className={styles.epitaph}
      role="region"
      aria-label="Dig summary"
      aria-live="polite"
    >
      <span>Here lie {t} links. </span>
      <span className={`${styles.stat} ${styles.alive}`}>
        <span aria-hidden="true">●</span>
        <span>{alive} alive</span>
      </span>
      {redirected > 0 && (
        <>
          <span className={styles.separator}>·</span>
          <span className={styles.stat}>
            <span>{redirected} redirected</span>
          </span>
        </>
      )}
      <span className={styles.separator}>·</span>
      <span className={`${styles.stat} ${styles.dead}`}>
        <span aria-hidden="true">✝</span>
        <span>{dead} dead</span>
      </span>
      {timedOut > 0 && (
        <>
          <span className={styles.separator}>·</span>
          <span className={styles.stat}>{timedOut} timed out</span>
        </>
      )}
      {resurrected > 0 && (
        <>
          <span className={styles.separator}>·</span>
          <span className={`${styles.stat} ${styles.risen}`}>
            <span aria-hidden="true">↑</span>
            <span>{resurrected} resurrected</span>
          </span>
        </>
      )}
      {lost > 0 && (
        <>
          <span className={styles.separator}>·</span>
          <span className={`${styles.stat} ${styles.lost}`}>
            <span>{lost} lost for good</span>
          </span>
        </>
      )}
      {skipped > 0 && (
        <>
          <span className={styles.separator}>·</span>
          <span className={`${styles.stat} ${styles.skipped}`}>
            <span>{skipped} skipped</span>
          </span>
        </>
      )}
    </div>
  );
}
