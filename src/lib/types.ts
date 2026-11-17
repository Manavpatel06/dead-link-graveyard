// ── Extraction ───────────────────────────────────────────────────────────────

export type InputFormat = 'url' | 'text' | 'markdown' | 'html';

export interface ExtractedLink {
  url: string;         // normalised URL
  text?: string;       // anchor text if available (Markdown/HTML)
  occurrences: number; // how many times it appeared in the source
}

export interface ExtractionResult {
  links: ExtractedLink[];
  capped: boolean;     // true if the 200-link cap was applied
  format: InputFormat;
}

// ── Classification ────────────────────────────────────────────────────────────

export type LinkStatus = 'alive' | 'redirected' | 'dead' | 'timeout' | 'skipped';

export type ClassifiedLink =
  | { status: 'alive';      url: string }
  | { status: 'redirected'; url: string; finalUrl: string }
  | { status: 'dead';       url: string; cause: string }
  | { status: 'timeout';    url: string }
  | { status: 'skipped';    url: string; reason: string };

// ── Archive ───────────────────────────────────────────────────────────────────

export interface Snapshot {
  url: string;         // full Wayback URL e.g. https://web.archive.org/web/20231015120000*/…
  timestamp: string;   // 14-digit YYYYMMDDHHmmss
  statusCode: number;
}

export type AvailabilityResult =
  | { ok: true;  snapshot: Snapshot }
  | { ok: false; reason: string };

export interface CdxResult {
  earliest?: Snapshot;
  latestAlive?: Snapshot; // latest with statusCode 200
  all: Snapshot[];
}

export type SnapshotSelection =
  | { found: true;  default: Snapshot; nearDate?: Snapshot; degraded?: boolean }
  | { found: false };

// ── Full link result (sent over the stream) ───────────────────────────────────

export type LinkResult =
  | { type: 'alive';      url: string; text?: string }
  | { type: 'redirected'; url: string; text?: string; finalUrl: string }
  | { type: 'dead';       url: string; text?: string; cause: string;
      snapshot: SnapshotSelection; firstSeen?: string; lastSeenAlive?: string }
  | { type: 'timeout';    url: string; text?: string;
      snapshot: SnapshotSelection }
  | { type: 'skipped';    url: string; text?: string; reason: string };

// ── Streaming API envelope ────────────────────────────────────────────────────

export type StreamEvent =
  | { event: 'start';  total: number; capped: boolean }
  | { event: 'result'; data: LinkResult }
  | { event: 'error';  url: string; message: string }
  | { event: 'done';   summary: EpitaphSummary };

export interface EpitaphSummary {
  total: number;
  alive: number;
  redirected: number;
  dead: number;
  resurrected: number; // dead + snapshot found
  lost: number;        // dead + no snapshot
  timedOut: number;
  skipped: number;     // SSRF-rejected or otherwise not checked
}
