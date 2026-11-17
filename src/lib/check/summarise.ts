import type { EpitaphSummary, LinkResult } from '../types';

/**
 * Build an EpitaphSummary from a completed array of LinkResults.
 */
export function summarise(results: LinkResult[]): EpitaphSummary {
  let alive = 0;
  let redirected = 0;
  let dead = 0;
  let resurrected = 0;
  let lost = 0;
  let timedOut = 0;
  let skipped = 0;

  for (const r of results) {
    switch (r.type) {
      case 'alive':
        alive++;
        break;
      case 'redirected':
        redirected++;
        break;
      case 'dead':
        dead++;
        if (r.snapshot.found) resurrected++;
        else lost++;
        break;
      case 'timeout':
        timedOut++;
        if (r.snapshot.found) resurrected++;
        else lost++;
        break;
      case 'skipped':
        skipped++;
        break;
    }
  }

  return {
    total: results.length,
    alive,
    redirected,
    dead,
    resurrected,
    lost,
    timedOut,
    skipped,
  };
}
