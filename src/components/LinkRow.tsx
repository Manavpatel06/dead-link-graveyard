import type { LinkResult } from '@/lib/types';
import styles from './LinkRow.module.css';

type AliveOrRedirectedOrSkipped = Extract<
  LinkResult,
  { type: 'alive' | 'redirected' | 'skipped' }
>;

interface LinkRowProps {
  result: AliveOrRedirectedOrSkipped;
}

/**
 * Row for alive, redirected, and skipped links.
 * Visually quieter than tombstone cards — these are the living (or unchecked).
 */
export default function LinkRow({ result }: LinkRowProps) {
  const display = result.text ?? result.url;

  if (result.type === 'alive') {
    return (
      <div className={styles.row} role="listitem">
        <span className={`${styles.chip} ${styles.aliveChip}`} aria-label="Status: Alive">
          <span aria-hidden="true">●</span> Alive
        </span>
        <div className={styles.info}>
          <div className={styles.url}>{display}</div>
          {result.text && <div className={styles.finalUrl}>{result.url}</div>}
        </div>
      </div>
    );
  }

  if (result.type === 'redirected') {
    return (
      <div className={styles.row} role="listitem">
        <span className={`${styles.chip} ${styles.redirectedChip}`} aria-label="Status: Redirected">
          <span aria-hidden="true">↪</span> Redirected
        </span>
        <div className={styles.info}>
          <div className={styles.url}>{display}</div>
          <div className={styles.arrow} aria-hidden="true">→</div>
          <div className={styles.finalUrl}>{result.finalUrl}</div>
        </div>
      </div>
    );
  }

  // skipped
  return (
    <div className={styles.row} role="listitem">
      <span className={`${styles.chip} ${styles.skippedChip}`} aria-label="Status: Skipped">
        <span aria-hidden="true">○</span> Skipped
      </span>
      <div className={styles.info}>
        <div className={styles.url}>{display}</div>
        <div className={styles.reason}>{result.reason}</div>
      </div>
    </div>
  );
}
