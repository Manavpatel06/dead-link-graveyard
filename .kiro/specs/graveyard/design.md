# Design: Dead Link Graveyard

## 1. Architecture overview

The app is a Next.js (App Router) project with no database. All state lives in the browser session for the duration of a single visit. External network access (link checking and Internet Archive lookups) happens exclusively in Next.js route handlers; the browser never makes those requests directly.

```
Browser
  │
  ├─ GET  /                     → Home page (Dig input form)
  ├─ POST /api/check-links       → SSE stream of LinkResult events
  └─ POST /api/archive           → JSON: best snapshot for one URL

Server (route handlers)
  │
  ├─ src/lib/extract/links.ts    URL extraction
  ├─ src/lib/check/ssrf.ts       SSRF filter
  ├─ src/lib/check/classify.ts   HTTP link classifier
  ├─ src/lib/archive/availability.ts  Wayback availability API
  ├─ src/lib/archive/cdx.ts      Wayback CDX API
  ├─ src/lib/archive/select.ts   Snapshot selection algorithm
  └─ src/lib/patch/{markdown,html}.ts  Document patching
```

No third-party state management library is used. The graveyard page holds results in `useState` / `useReducer`; the SSE stream pushes updates into that reducer.

---

## 2. Module boundaries in `src/lib/`

### `src/lib/types.ts`

Defines all shared discriminated unions and plain data types. No framework imports.

### `src/lib/extract/links.ts`

**Responsibility**: Given a string (plain text, Markdown, or HTML), return a de-duplicated ordered array of `ExtractedLink` objects.

**Inputs**: `(source: string, format: 'text' | 'markdown' | 'html') => ExtractedLink[]`

**Strategy**:
- Plain text: regex over the string for bare `https?://…` patterns.
- Markdown: parse `[text](url)` with a regex, `<url>` autolinks, and fall through to bare-URL extraction.
- HTML: use the WHATWG `URL` parser to validate, then regex `href="…"` and `src="…"` attributes; also apply the bare-URL pass.
- De-duplicate by normalised URL (lowercase scheme and host, strip trailing slash from bare domains).
- Filter out non-http(s) schemes after extraction.
- Cap at 200; return an `{ links: ExtractedLink[]; capped: boolean }` envelope.

### `src/lib/check/ssrf.ts`

**Responsibility**: Given a URL string, determine whether it is safe to fetch.

**Inputs**: `(url: string) => Promise<{ safe: true } | { safe: false; reason: string }>`

**Algorithm** (see §4 for details).

### `src/lib/check/classify.ts`

**Responsibility**: Given a URL that has passed the SSRF check, perform an HTTP HEAD (falling back to GET for servers that reject HEAD) and return a `ClassifiedLink`.

**Inputs**: `(url: string, options: ClassifyOptions) => Promise<ClassifiedLink>`

**Options**: `{ timeoutMs: number; maxRedirects: number }`

### `src/lib/archive/availability.ts`

**Responsibility**: Query `https://archive.org/wayback/available?url=<url>` and return a typed result.

**Inputs**: `(url: string, timestamp?: string) => Promise<AvailabilityResult>`

### `src/lib/archive/cdx.ts`

**Responsibility**: Query `https://web.archive.org/cdx/search/cdx` with appropriate parameters to find the earliest and latest captures.

**Inputs**: `(url: string, options: CdxOptions) => Promise<CdxResult>`

**Options**: `{ limit: number; filter?: string; from?: string; to?: string }`

### `src/lib/archive/select.ts`

**Responsibility**: Given CDX and availability results, choose the best replacement snapshot.

**Inputs**: `(url: string, pageDate?: Date) => Promise<SnapshotSelection>`

**Algorithm** (see §6 for details).

### `src/lib/patch/markdown.ts`

**Responsibility**: Given a Markdown string and a map of `original URL → replacement URL`, return a new string with dead links replaced.

**Inputs**: `(source: string, replacements: Map<string, string>) => string`

**Invariant**: bytes outside replaced link positions are identical to the original.

### `src/lib/patch/html.ts`

**Responsibility**: Same contract as `patch/markdown.ts` but for HTML `href` attributes.

**Inputs**: `(source: string, replacements: Map<string, string>) => string`

---

## 3. Shared data types (`src/lib/types.ts`)

```typescript
// ── Extraction ──────────────────────────────────────────────────────────────

export type InputFormat = 'url' | 'text' | 'markdown' | 'html';

export interface ExtractedLink {
  url: string;           // normalised URL
  text?: string;         // anchor text if available (Markdown/HTML)
  occurrences: number;   // how many times it appeared in the source
}

export interface ExtractionResult {
  links: ExtractedLink[];
  capped: boolean;       // true if the 200-link cap was applied
  format: InputFormat;
}

// ── Classification ───────────────────────────────────────────────────────────

export type LinkStatus = 'alive' | 'redirected' | 'dead' | 'timeout' | 'skipped';

export type ClassifiedLink =
  | { status: 'alive';      url: string }
  | { status: 'redirected'; url: string; finalUrl: string }
  | { status: 'dead';       url: string; cause: string }   // cause: "404 Not Found", "DNS failure", …
  | { status: 'timeout';    url: string }
  | { status: 'skipped';    url: string; reason: string }; // SSRF-rejected, not checked

// ── Archive ──────────────────────────────────────────────────────────────────

export interface Snapshot {
  url: string;           // full Wayback URL, e.g. https://web.archive.org/web/20231015120000*/…
  timestamp: string;     // 14-digit YYYYMMDDHHmmss
  statusCode: number;
}

export type AvailabilityResult =
  | { ok: true;  snapshot: Snapshot }
  | { ok: false; reason: string };

export interface CdxResult {
  earliest?: Snapshot;
  latestAlive?: Snapshot;   // latest with statusCode 200
  all: Snapshot[];
}

export type SnapshotSelection =
  | { found: true;  default: Snapshot; nearDate?: Snapshot; degraded?: boolean }
  | { found: false };

// ── Full link result (sent over the stream) ──────────────────────────────────

export type LinkResult =
  | { type: 'alive';       url: string; text?: string }
  | { type: 'redirected';  url: string; text?: string; finalUrl: string }
  | { type: 'dead';        url: string; text?: string; cause: string;
      snapshot: SnapshotSelection; firstSeen?: string; lastSeenAlive?: string }
  | { type: 'timeout';     url: string; text?: string;
      snapshot: SnapshotSelection }
  | { type: 'skipped';     url: string; text?: string; reason: string };

// ── Streaming API envelope ───────────────────────────────────────────────────

export type StreamEvent =
  | { event: 'start';    total: number; capped: boolean }
  | { event: 'result';   data: LinkResult }
  | { event: 'error';    url: string; message: string }
  | { event: 'done';     summary: EpitaphSummary };

export interface EpitaphSummary {
  total: number;
  alive: number;
  redirected: number;
  dead: number;
  resurrected: number;   // dead + snapshot found
  lost: number;          // dead + no snapshot
  timedOut: number;
  skipped: number;       // SSRF-rejected or otherwise not checked
}
```

---

## 4. SSRF protection design

Implemented entirely in `src/lib/check/ssrf.ts`.  The check is called:
1. Before fetching a user-supplied page URL in the `check-links` route handler.
2. Before every link-check fetch in `classify.ts`.
3. After each redirect in `classify.ts` (the redirect target is re-validated).

**Algorithm**:

```
function isSafeUrl(rawUrl: string): Promise<{ safe: true } | { safe: false; reason: string }>

1. Parse with the WHATWG URL constructor; reject if it throws (malformed).
2. Reject if scheme is not 'http:' or 'https:'.
3. Resolve the hostname to IPv4 and IPv6 addresses using dns.promises.lookup with { all: true }.
4. For each resolved address, reject if it falls in any blocked range:
     IPv4 blocked ranges:
       10.0.0.0/8
       172.16.0.0/12
       192.168.0.0/16
       127.0.0.0/8      (loopback)
       169.254.0.0/16   (link-local / metadata)
       0.0.0.0/8
     IPv6 blocked ranges:
       ::1/128           (loopback)
       fc00::/7          (unique local)
       fe80::/10         (link-local)
     Specific metadata IPs:
       169.254.169.254   (AWS/GCP/Azure metadata)
5. If all addresses are safe, return { safe: true }.
```

The range check is implemented with pure arithmetic (no regex on IP strings) to prevent bypass via unusual string representations.

**SSRF result in classification**: when `isSafeUrl` returns `{ safe: false }` for the _initial_ URL (before any fetch), the link is classified as `skipped` — not `dead` — with a plain user-facing reason ("Private or local address, not checked"). Skipped links are excluded from the archive lookup, excluded from tombstone display, and tallied in `EpitaphSummary.skipped`. When SSRF fires on a _redirect target_, the link is still classified as `dead`.

---

## 5. Streaming API contract

### `POST /api/check-links`

**Request body** (JSON):
```jsonc
{
  "type": "url" | "text" | "markdown" | "html",
  "input": "<URL string or pasted document>"
}
```

**Response**: `Content-Type: text/event-stream`, `Transfer-Encoding: chunked`

Each event is a standard SSE frame:
```
event: start
data: {"total":42,"capped":false}

event: result
data: {"type":"alive","url":"https://example.com"}

event: result
data: {"type":"dead","url":"https://gone.example","cause":"404 Not Found","snapshot":{"found":true,"default":{…}},"firstSeen":"2009-03-01","lastSeenAlive":"2022-10-15"}

event: result
data: {"type":"skipped","url":"http://192.168.1.1/admin","reason":"Private or local address, not checked"}

event: done
data: {"total":42,"alive":35,"redirected":2,"dead":4,"resurrected":3,"lost":1,"timedOut":0,"skipped":1}
```

**Error frame** (per-link, non-fatal):
```
event: error
data: {"url":"https://…","message":"SSRF: private address"}
```

The stream closes after the `done` event. A fatal error (e.g., the page URL cannot be fetched) is sent as an HTTP 4xx/5xx response before the stream opens.

**Concurrency model** (server side):
- Extract links from the input.
- Feed links into a bounded pool (max 10) using an async queue.
- As each `ClassifiedLink` resolves, immediately write the SSE `result` event.
- After all link checks complete, fan out archive lookups (max 5 concurrent) for dead/timeout links, writing updated `result` events as each resolves.
- Write the `done` event and close the stream.

### `POST /api/archive`

Provided as a secondary endpoint for on-demand re-queries (e.g., user refreshes a single tombstone).

**Request body**:
```jsonc
{ "url": "<original dead URL>", "pageDate": "<ISO date string, optional>" }
```

**Response** (JSON): `SnapshotSelection` as defined in `types.ts`.

---

## 6. Snapshot selection algorithm

Implemented in `src/lib/archive/select.ts`.

```
async function selectSnapshot(url, pageDate?):
  1. Query the CDX API with filter=statuscode:200, limit=-1 → latestAlive.
  2. If CDX has a 200 snapshot, that is the definitive `default`. degraded = false.
  3. If no 200 snapshot: query the Wayback availability API.
     If it returns a snapshot with statusCode 200, use it as `default`.
  4. If still no 200 snapshot: query CDX without status filter.
     - Filter out 4xx/5xx captures.
     - If any non-error capture exists, use the latest as `default`. Set degraded = true.
     - If the only captures have 4xx/5xx status, return { found: false }.
  5. If nothing at all: return { found: false }.
  6. Collect tombstone dates:
     - firstSeen: timestamp of the earliest capture of any status (ISO date YYYY-MM-DD).
     - lastSeenAlive: timestamp of the latest capture with status 200 (ISO date YYYY-MM-DD).
  7. If pageDate is provided:
     a. Query CDX for snapshots around pageDate ordered by proximity.
     b. If a snapshot nearest to pageDate differs from `default`, include it as `nearDate`.
```

**Back-off**: if any Wayback API call returns HTTP 429 or 5xx, wait 1 s × 2^(attempt−1) and retry up to 2 additional times before giving up. No retries on 429 (per archive-api rules).

---

## 7. Document patching design

### Markdown (`src/lib/patch/markdown.ts`)

The patcher operates on the original source string using **offset-based replacement** rather than re-serialising a parsed AST, which preserves whitespace and formatting exactly.

```
function patchMarkdown(source, replacements):
  1. Find all link occurrences in the source: [text](url) and <url> and bare URLs.
  2. Build a list of { start, end, url } spans sorted by start position.
  3. Walk the spans in reverse order (highest offset first).
  4. For each span whose url is a key in replacements, splice the replacement URL into the
     source string at that position.
  5. Return the resulting string.
```

Reverse-order replacement means earlier offsets are not invalidated by earlier changes.

### HTML (`src/lib/patch/html.ts`)

Same offset-based strategy, finding `href="url"` and `src="url"` attribute values and replacing only the URL portion between the quotes.

---

## 8. Error handling strategy

Errors are classified into two categories:

**Fatal errors** (stop the whole job):
- Input URL cannot be fetched (non-2xx or network error).
- Extracted zero links.
- Input yields more than 200 links after the cap warning.

These are returned as HTTP 4xx/5xx before the stream opens.

**Per-link errors** (non-fatal, included in results):
- SSRF rejection → `error` SSE event for that URL; link is excluded from count.
- Classify timeout → `timeout` result.
- Archive lookup failure after retries → `{ found: false }` snapshot.

**Client-side error handling**:
- Stream connection lost: show partial results with an error banner; allow re-submission.
- Clipboard API unavailable: fall back to selecting a text input.
- Download generation failure: show an inline error message.

---

## 9. Testing strategy

### Unit tests (Vitest)

| Module | What is tested |
|---|---|
| `extract/links.ts` | Plain text, Markdown, HTML extraction; de-duplication; cap; non-http(s) filtering |
| `check/ssrf.ts` | Each blocked IP range; edge cases (IPv6, redirected metadata IP); safe addresses allowed |
| `check/classify.ts` | Each `LinkStatus` branch with mocked `fetch`; redirect counting; timeout |
| `archive/availability.ts` | Happy path; missing snapshot; malformed JSON |
| `archive/cdx.ts` | Rows parsed correctly; empty result; partial row |
| `archive/select.ts` | Default selection; near-date selection; fallback to any snapshot; `{ found: false }` |
| `patch/markdown.ts` | Single replacement; multiple replacements; unchanged links; no-op when no matches |
| `patch/html.ts` | `href` replacement; `src` replacement; unchanged attributes |

### Property-based tests (fast-check)

The following properties are tested with generated inputs:

| Property | Module | Why |
|---|---|---|
| **Round-trip**: extracting links from a generated Markdown document and patching those links back yields a string that re-extracts to the same set of URLs | `extract/links.ts` + `patch/markdown.ts` | Ensures the extractor and patcher agree on positions |
| **Round-trip**: same property for HTML | `extract/links.ts` + `patch/html.ts` | Same |
| **Idempotence**: patching a document twice with the same replacement map produces the same output as patching once | `patch/markdown.ts`, `patch/html.ts` | Prevents double-substitution bugs |
| **SSRF safety**: any URL whose hostname is an arbitrary string in one of the blocked CIDR ranges is always rejected | `check/ssrf.ts` | Guards against range-arithmetic bugs |
| **De-duplication**: the number of unique URLs returned by the extractor is always ≤ the total occurrences found | `extract/links.ts` | Structural invariant |
| **Cap invariant**: the extractor never returns more than 200 links regardless of input size | `extract/links.ts` | Enforces the product limit |

### Integration / route handler tests

Route handlers (`check-links`, `archive`) are tested with mocked `src/lib` dependencies to verify:
- Correct SSE framing (each event is valid JSON, event names match the type).
- The stream closes after `done`.
- A fatal error returns HTTP 4xx before the stream opens.
- The archive endpoint returns the correct `SnapshotSelection` shape.

### UI / accessibility tests

- Keyboard navigation tested manually against the WCAG 2.1 AA checklist.
- `prefers-reduced-motion` verified by toggling the Chrome DevTools override and confirming no animations play.
- Color contrast verified with a browser DevTools accessibility audit.
