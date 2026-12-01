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
 * Plain row for alive, redirected, and skipped links.
 * No chips, no badges — status is a text label in Slate.
 */
export default function LinkRow({ result }: LinkRowProps) {
  const display = result.text ?? result.url;

  if (result.type === 'alive') {
    return (
      <li className={styles.row} role="listitem">
        <span className={styles.status} aria-label="Status: Alive">Alive</span>
        <div className={styles.info}>
          <div className={styles.url}>{display}</div>
          {result.text && (
            <div className={styles.finalUrl}>{result.url}</div>
          )}
        </div>
      </li>
    );
  }

  if (result.type === 'redirected') {
    return (
      <li className={styles.row} role="listitem">
        <span className={styles.status} aria-label="Status: Redirected">Redirected</span>
        <div className={styles.info}>
          <div className={styles.url}>{display}</div>
          <div className={styles.finalUrl}>{result.finalUrl}</div>
        </div>
      </li>
    );
  }

  // skipped
  return (
    <li className={styles.row} role="listitem">
      <span className={styles.status} aria-label="Status: Skipped">Skipped</span>
      <div className={styles.info}>
        <div className={styles.url}>{display}</div>
        <div className={styles.reason}>{result.reason}</div>
      </div>
    </li>
  );
}
