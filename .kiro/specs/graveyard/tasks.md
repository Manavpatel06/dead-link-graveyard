# Tasks: Dead Link Graveyard

Tasks are ordered so that every task's dependencies are complete before it starts. Pure library modules and their tests come first; route handlers second; UI third; polish and accessibility last. Each task lists the requirements it satisfies.

---

## Phase 1 — Project scaffolding

### Task 1 — Initialise Next.js project ✅
**Satisfies**: all requirements (foundation)

- Scaffold a new Next.js 14+ project with the App Router, TypeScript strict mode, and no default example files.
- Add `vitest`, `@vitest/coverage-v8`, and `fast-check` as dev dependencies.
- Configure `vitest.config.ts` to find tests in `tests/` mirroring `src/lib/`.
- Add a `tsconfig.json` with `"strict": true` and path alias `@/*` for `src/*`.
- Add an MIT `LICENSE` file.
- Confirm `npm test` runs and exits zero (no tests yet).

**Verifiable**: `npm run build` succeeds; `npm test` exits zero.

---

### Task 2 — Define shared types ✅
**Satisfies**: REQ-04, REQ-05, REQ-07, REQ-08, REQ-13, REQ-14

- Create `src/lib/types.ts` containing all types from the design: `InputFormat`, `ExtractedLink`, `ExtractionResult`, `LinkStatus`, `ClassifiedLink`, `Snapshot`, `AvailabilityResult`, `CdxResult`, `SnapshotSelection`, `LinkResult`, `StreamEvent`, `EpitaphSummary`.
- No logic; exports only.
- Confirm the file compiles with `tsc --noEmit`.

**Verifiable**: `tsc --noEmit` exits zero; every type listed in `design.md §3` is exported.

---

## Phase 2 — Pure library modules and their tests

### Task 3 — Link extractor: implementation ✅
**Satisfies**: REQ-04

- Create `src/lib/extract/links.ts`.
- Export `extractLinks(source: string, format: InputFormat): ExtractionResult`.
- Handle plain text (bare URL regex), Markdown (`[text](url)`, `<url>`, bare), HTML (`href`, `src`, bare).
- De-duplicate by normalised URL.
- Filter out non-http(s) schemes.
- Cap at 200 and set `capped: true` when exceeded.
- Return `format` echoed in the result.

**Verifiable**: function is importable with no runtime errors on empty input.

---

### Task 4 — Link extractor: unit tests ✅
**Satisfies**: REQ-04

- Create `tests/extract/links.test.ts`.
- Unit tests: plain text extraction; Markdown `[text](url)` extraction; Markdown `<url>` autolink; HTML `href`; de-duplication collapses duplicates; cap at 200 sets `capped: true`; non-http(s) URLs absent from output; zero URLs returns empty array.
- Property-based tests (fast-check):
  - **Cap invariant**: generated input never causes more than 200 results.
  - **De-duplication**: `links.length <= total occurrences`.

**Verifiable**: `npm test tests/extract` exits zero; all assertions pass.

---

### Task 5 — SSRF filter: implementation ✅
**Satisfies**: REQ-06

- Create `src/lib/check/ssrf.ts`.
- Export `isSafeUrl(url: string): Promise<{ safe: true } | { safe: false; reason: string }>`.
- Reject non-http(s) schemes (synchronously, before DNS).
- Resolve hostname with `dns.promises.lookup({ all: true })`.
- Reject if any resolved address falls in the blocked ranges listed in `design.md §4`.
- Use pure arithmetic (convert dotted-decimal to uint32) for IPv4 range checks; use bigint arithmetic for IPv6.

**Verifiable**: function returns `{ safe: false }` for `http://127.0.0.1`, `http://10.0.0.1`, `http://169.254.169.254`, `ftp://example.com`; returns `{ safe: true }` for `https://example.com` (mocked DNS).

---

### Task 6 — SSRF filter: unit and property-based tests ✅
**Satisfies**: REQ-06

- Create `tests/check/ssrf.test.ts`.
- Unit tests: each blocked IPv4 range boundary; IPv6 loopback (`::1`); link-local IPv6; non-http scheme; metadata IP `169.254.169.254`; safe public address passes.
- Property-based tests (fast-check):
  - **Blocked range coverage**: generate random IPs within each blocked CIDR and assert they are always rejected.
  - **Safe range**: generate IPs outside all blocked ranges and assert they are always accepted (mock DNS).

**Verifiable**: `npm test tests/check/ssrf` exits zero.

---

### Task 7 — Link classifier: implementation ✅
**Satisfies**: REQ-05, REQ-06

- Create `src/lib/check/classify.ts`.
- Export `classifyLink(url: string, options: ClassifyOptions): Promise<ClassifiedLink>`.
- Call `isSafeUrl` before every fetch, including after each redirect.
- Use `fetch` with `redirect: 'manual'` to control redirect handling.
- Follow up to `options.maxRedirects` (default 5) hops; beyond that, record as redirected with final URL.
- Use `AbortController` with `options.timeoutMs` (default 10 000) to enforce the timeout.
- Send only HEAD (fall back to GET if 405).
- Read status code and `Location` header only; do not buffer the body.
- Map responses to `ClassifiedLink` per `design.md §2`.

**Verifiable**: unit-testable with a mocked `fetch`; compiles without errors.

---

### Task 8 — Link classifier: unit tests ✅
**Satisfies**: REQ-05

- Create `tests/check/classify.test.ts`.
- Tests (all with mocked `fetch` / `isSafeUrl`): 200 → `alive`; 301 chain to 200 → `redirected`; 301 chain > 5 → `redirected`; 404 → `dead` with cause "404 Not Found"; DNS error → `dead` with cause "DNS failure"; timeout → `timeout`; SSRF rejection on redirect target → `dead`.

**Verifiable**: `npm test tests/check/classify` exits zero.

---

### Task 9 — Wayback availability API client: implementation ✅
**Satisfies**: REQ-07

- Create `src/lib/archive/availability.ts`.
- Export `queryAvailability(url: string, timestamp?: string): Promise<AvailabilityResult>`.
- Call `https://archive.org/wayback/available?url=<url>[&timestamp=<ts>]`.
- Parse the JSON response into `AvailabilityResult`.
- Include a descriptive `User-Agent` header.
- Return `{ ok: false, reason }` on network error, non-2xx, or missing snapshot.

**Verifiable**: compiles; returns `AvailabilityResult` shape.

---

### Task 10 — Wayback availability API client: unit tests ✅
**Satisfies**: REQ-07

- Create `tests/archive/availability.test.ts`.
- Tests (mocked `fetch`): snapshot found → `{ ok: true, snapshot: … }`; no snapshot in response → `{ ok: false }`; HTTP 429 → `{ ok: false, reason: 'rate-limited' }`; malformed JSON → `{ ok: false }`.

**Verifiable**: `npm test tests/archive/availability` exits zero.

---

### Task 11 — Wayback CDX API client: implementation ✅
**Satisfies**: REQ-07, REQ-08

- Create `src/lib/archive/cdx.ts`.
- Export `queryCdx(url: string, options: CdxOptions): Promise<CdxResult>`.
- Call `https://web.archive.org/cdx/search/cdx` with parameters: `output=json`, `url`, `limit`, optional `filter`, `from`, `to`, `fl=timestamp,statuscode,original`.
- Parse the CDX JSON array format (first row is field names).
- Identify `earliest` (first row, any status) and `latestAlive` (latest row with statusCode 200).
- Include `User-Agent` header.
- Return `{ earliest, latestAlive, all }`.

**Verifiable**: compiles; handles empty CDX response (zero rows).

---

### Task 12 — Wayback CDX API client: unit tests ✅
**Satisfies**: REQ-07

- Create `tests/archive/cdx.test.ts`.
- Tests (mocked `fetch`): normal multi-row response parses correctly; empty response returns `{ earliest: undefined, latestAlive: undefined, all: [] }`; response with no 200-status rows has `latestAlive: undefined`; partial row (missing fields) does not throw.

**Verifiable**: `npm test tests/archive/cdx` exits zero.

---

### Task 13 — Snapshot selection algorithm: implementation ✅
**Satisfies**: REQ-07

- Create `src/lib/archive/select.ts`.
- Export `selectSnapshot(url: string, pageDate?: Date): Promise<SnapshotSelection>`.
- Implement the algorithm from `design.md §6`:
  1. Query availability API; if 200 snapshot found, treat as initial candidate.
  2. Query CDX with `filter=statuscode:200`, take latest → definitive `default`.
  3. Fallback: CDX without filter if no 200 snapshot found.
  4. If nothing: `{ found: false }`.
  5. If `pageDate`: CDX near that date; set `nearDate` if differs from default.
- Implement exponential back-off (1 s, 2 s) on 429/5xx, up to 2 retries.

**Verifiable**: compiles; returns `SnapshotSelection` shape; back-off is exercised in tests.

---

### Task 14 — Snapshot selection: unit tests ✅
**Satisfies**: REQ-07

- Create `tests/archive/select.test.ts`.
- Tests (mocked API clients): default is latest 200 from CDX; near-date snapshot differs from default and is included; fallback to any snapshot when no 200 exists; `{ found: false }` when no capture at all; back-off retries on 429 (verify timing with fake timers).

**Verifiable**: `npm test tests/archive/select` exits zero.

---

### Task 15 — Markdown patcher: implementation ✅
**Satisfies**: REQ-12

- Create `src/lib/patch/markdown.ts`.
- Export `patchMarkdown(source: string, replacements: Map<string, string>): string`.
- Collect all link spans (`[text](url)`, `<url>`, bare URL) with start/end byte offsets.
- Apply replacements in reverse offset order.
- Bytes outside replaced positions must be unchanged.

**Verifiable**: a single-replacement round-trip produces the expected string.

---

### Task 16 — Markdown patcher: unit and property-based tests ✅
**Satisfies**: REQ-12

- Create `tests/patch/markdown.test.ts`.
- Unit tests: single replacement; multiple replacements; non-matching URL left unchanged; Markdown with both `[text](url)` and bare URL forms; empty replacements map returns source unchanged.
- Property-based tests (fast-check):
  - **Round-trip**: generate a Markdown document with `[text](url)` links → extract → patch → re-extract → same URL set.
  - **Idempotence**: patch twice with the same map = patch once.

**Verifiable**: `npm test tests/patch/markdown` exits zero.

---

### Task 17 — HTML patcher: implementation ✅
**Satisfies**: REQ-12

- Create `src/lib/patch/html.ts`.
- Export `patchHtml(source: string, replacements: Map<string, string>): string`.
- Collect `href="url"` and `src="url"` attribute spans with offsets.
- Apply replacements in reverse offset order.
- Bytes outside replaced positions must be unchanged.

**Verifiable**: a single-replacement round-trip produces the expected string.

---

### Task 18 — HTML patcher: unit and property-based tests ✅
**Satisfies**: REQ-12

- Create `tests/patch/html.test.ts`.
- Unit tests: `href` replacement; `src` replacement; non-matching URL unchanged; mixed attributes; empty map returns source unchanged.
- Property-based tests (fast-check):
  - **Round-trip**: generate HTML with `<a href="url">` links → extract → patch → re-extract → same URL set.
  - **Idempotence**: patch twice = patch once.

**Verifiable**: `npm test tests/patch/html` exits zero.

---

## Phase 3 — Route handlers

### Task 19 — `POST /api/check-links` route handler ✅
**Satisfies**: REQ-01, REQ-02, REQ-04, REQ-05, REQ-06, REQ-14, REQ-15

- Create `src/app/api/check-links/route.ts`.
- Parse and validate the JSON request body (`type`, `input`).
- If `type === 'url'`: call `isSafeUrl`; fetch the page; extract links from the response body.
- Otherwise: extract links directly from `input`.
- Return HTTP 400 if zero links are extracted or if the page URL cannot be fetched.
- Return HTTP 400 if input is empty.
- Open an SSE stream; write `start` event with `total` and `capped`.
- Feed links into a bounded async pool (max 10); for each result write a `result` SSE event.
- After all link checks, fan out archive lookups (max 5) for dead/timeout links; write updated `result` events.
- Write `done` event with final `EpitaphSummary`; close the stream.
- Keep route handler under 80 lines by delegating to `src/lib`.

**Verifiable**: `curl -X POST /api/check-links -d '{"type":"text","input":"https://example.com"}'` returns an SSE stream with `start`, at least one `result`, and `done` events.

---

### Task 20 — `POST /api/archive` route handler ✅
**Satisfies**: REQ-07

- Create `src/app/api/archive/route.ts`.
- Parse and validate JSON body (`url`, optional `pageDate`).
- Call `selectSnapshot(url, pageDate)`.
- Return JSON `SnapshotSelection`.
- Return HTTP 400 for missing `url` or failed SSRF check.

**Verifiable**: `curl -X POST /api/archive -d '{"url":"https://gone.example"}'` returns a valid `SnapshotSelection` JSON object.

---

### Task 21 — Route handler integration tests ✅
**Satisfies**: REQ-14, REQ-05, REQ-06

- Create `tests/api/check-links.test.ts` and `tests/api/archive.test.ts`.
- Mock all `src/lib` functions.
- Verify: SSE frames are valid JSON with correct `event` names; `done` event closes the stream; fatal input errors return HTTP 4xx before stream opens; archive endpoint returns correct shape; SSRF rejection returns HTTP 400.

**Verifiable**: `npm test tests/api` exits zero.

---

## Phase 3b — Smoke-test fixes

### Task 3b-1 — Skipped link type for SSRF-rejected URLs ✅
**Satisfies**: REQ-06

- Add `'skipped'` variant to `LinkStatus`, `ClassifiedLink`, `LinkResult`, and `EpitaphSummary.skipped` counter in `src/lib/types.ts`.
- Update `src/lib/check/classify.ts`: when `isSafeUrl` rejects the _initial_ URL, return `{ status: 'skipped', url, reason: 'Private or local address, not checked' }` instead of `{ status: 'dead' }`.
- Update `src/lib/check/summarise.ts` to tally `skipped` separately from `dead`.
- Update `src/app/api/check-links/route.ts`: emit `type: 'skipped'` results immediately; never send skipped links to archive lookup.
- Update `tests/check/classify.test.ts`: SSRF rejection on initial URL → `skipped`; user-facing reason does not start with "SSRF:".
- Update `tests/api/check-links.test.ts`: skipped links appear as `type: 'skipped'`; `selectSnapshot` not called; `done.summary.skipped` incremented.

**Verifiable**: `npm test` exits zero; `http://192.168.1.1/admin` classified as `skipped`, not `dead`.

---

### Task 3b-2 — Snapshot selection: 200-only default, degraded fallback ✅
**Satisfies**: REQ-07

- Update `src/lib/archive/select.ts`:
  - The default snapshot MUST have HTTP status 200.
  - 4xx/5xx captures are NEVER offered as default.
  - When no 200 capture exists but a non-4xx/5xx capture exists (e.g. 301/302), set `degraded: true` on `SnapshotSelection` and use that capture as a fallback.
  - When all captures are 4xx/5xx (or none exist), return `{ found: false }`.
- Add `degraded?: boolean` to the `found: true` branch of `SnapshotSelection` in `src/lib/types.ts`.
- Update `tests/archive/select.test.ts`:
  - 404/302 captures are not offered as default when a 200 exists.
  - Only-4xx/5xx captures → `{ found: false }`.
  - Non-200/non-4xx fallback → `found: true`, `degraded: true`.
  - Clean 200 default → no `degraded` flag.

**Verifiable**: `npm test tests/archive/select` exits zero.

---

### Task 3b-3 — Tombstone dates: firstSeen and lastSeenAlive ✅
**Satisfies**: REQ-08

- Update `src/lib/archive/select.ts` to query CDX for the earliest capture (any status) and the latest 200 capture, and return `firstSeen` and `lastSeenAlive` as ISO dates (`YYYY-MM-DD`) alongside the `SnapshotSelection`.
- Export a `SnapshotWithDates` interface from `select.ts` to carry both the selection and the dates.
- Update `src/app/api/check-links/route.ts` to pass `firstSeen` and `lastSeenAlive` from `SnapshotWithDates` onto the `dead` `LinkResult`.
- Update `tests/archive/select.test.ts`: firstSeen populated from earliest CDX capture; lastSeenAlive populated from latest 200 CDX capture; both absent when no captures.

**Verifiable**: a `dead` result carries `firstSeen` and `lastSeenAlive` ISO date fields when the archive has captures.

---

### Task 3b-4 — Soft-dead redirect detection ✅
**Satisfies**: REQ-05

- Update `src/lib/check/classify.ts`: after following a redirect chain to a 2xx response, check whether the redirect from the original URL to the final URL looks like a "soft-dead" redirect using `isSoftDeadRedirect(originalUrl, finalUrl)`.
  - Soft-dead: original has a non-trivial path, final URL is a root or near-root of a _different_ registrable domain, with no query string.
  - Same-site (http→https, www→apex, trailing slash, path change on same domain) → still `redirected`.
  - Cross-domain path→root → `dead` with cause "Redirects to an unrelated home page".
- Update `tests/check/classify.test.ts`:
  - `http://www.geocities.com/SiliconValley/Heights/1234/` → `https://www.yahoo.com/` → `dead`, cause "Redirects to an unrelated home page".
  - Same-domain http→https → `redirected`.
  - Same-domain www→apex → `redirected`.
  - Cross-domain redirect to deep path → `redirected`.
  - Original URL with root-only path → `redirected`.

**Verifiable**: `npm test tests/check/classify` exits zero.

---

## Phase 4 — UI components

### Task 22 — Root layout and global theme ✅
**Satisfies**: REQ-18

- Edit `src/app/layout.tsx`: set `<html lang="en">`, load an open-licence serif font (e.g., Lora from Google Fonts or a system-serif stack), set `<meta name="viewport">`.
- Create global CSS with the Halloween graveyard-at-dusk palette: deep dark background (e.g., `#1a1a2e`), warm stone grey for tombstones, amber/orange accent, off-white body text.
- Apply the `prefers-reduced-motion` global reset: `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }`.
- Confirm all text colours pass WCAG AA contrast (4.5:1 body, 3:1 large) using a contrast checker.

**Verifiable**: dev server shows a dark-themed page; reduced-motion override in DevTools suppresses all animations.

---

### Task 23 — `MotionWrapper` component ✅
**Satisfies**: REQ-17

- Create `src/components/MotionWrapper.tsx` and `MotionWrapper.module.css`.
- Accept `children`, `animation` (class name), and optional `reduced` (boolean) props.
- When `reduced` is false (or unset) and motion is allowed, apply the animation class.
- When `reduced` is true, render children with no animation class.
- Detect `prefers-reduced-motion` via a `matchMedia` hook; memoize the result.

**Verifiable**: toggling the DevTools media override changes whether the animation class is present.

---

### Task 24 — `CopyButton` component ✅
**Satisfies**: REQ-10, REQ-11

- Create `src/components/CopyButton.tsx` and `CopyButton.module.css`.
- Accept `text: string` and `label: string` props.
- On click: call `navigator.clipboard.writeText`; on success show "Copied!" for 2 s; fall back to selecting a visible `<input>` containing `text` if the clipboard API is unavailable.
- Keyboard accessible (native `<button>`).
- Focus indicator visible.

**Verifiable**: clicking the button in a browser copies the text; "Copied!" feedback appears and disappears.

---

### Task 25 — `LinkRow` component (alive / redirected)
**Satisfies**: REQ-09

- Create `src/components/LinkRow.tsx` and `LinkRow.module.css`.
- Accept a `LinkResult` of type `alive` or `redirected`.
- Alive: show URL with a green status chip labelled "Alive"; status not conveyed by color alone (include text label and icon).
- Redirected: show original URL, "Redirected →" label, and final URL.
- Visually distinct from tombstone cards.

**Verifiable**: renders without errors for both `alive` and `redirected` fixture data.

---

### Task 26 — `Tombstone` component (dead / timeout)
**Satisfies**: REQ-08, REQ-10, REQ-17

- Create `src/components/Tombstone.tsx` and `Tombstone.module.css`.
- Accept a `LinkResult` of type `dead` or `timeout`.
- Display: original URL or link text, hostname, cause of death, "first seen" date, "last seen alive" date (or "No capture found").
- When `snapshot.found` is true: show a "Resurrect" button (opens archive URL in new tab) and a `CopyButton` for the archive URL.
- Apply a tombstone-rise CSS animation on mount when motion is allowed; suppress with `MotionWrapper`.
- When `snapshot.found` is false: show "Lost — no archive copy" in place of resurrect controls.
- Status conveyed by text, not color alone.

**Verifiable**: renders correctly for a dead link with snapshot; renders correctly with no snapshot; reduced-motion override suppresses the rise animation.

---

### Task 27 — `Epitaph` component
**Satisfies**: REQ-13

- Create `src/components/Epitaph.tsx` and `Epitaph.module.css`.
- Accept `summary: EpitaphSummary` and `inProgress: boolean`.
- When `inProgress` is true: render "Checking… N / total links" with an `aria-live="polite"` region.
- When complete: render the full epitaph line "N checked · N alive · N dead · N resurrected · N lost".
- Format: atmospheric flavour text that wraps the counts (e.g., "Here lie N souls…") but keeps counts machine-readable.

**Verifiable**: renders in-progress and complete states; counts update without page reload.

---

### Task 28 — Home page (`/`)
**Satisfies**: REQ-01, REQ-02, REQ-03

- Edit `src/app/page.tsx`.
- Render a URL input field and a text area input; only one may be used at a time (UI should indicate this).
- "Dig" submit button; validate client-side before submit (non-empty, valid URL syntax for the URL field).
- Empty state: "Try a sample" button that populates the text area with the built-in sample document and auto-submits.
- The sample document MUST contain at least 5 links with at least 2 likely-dead URLs.
- On submit: POST to `/api/check-links`; navigate to `/graveyard` passing the stream as state or via a shared context.
- Display an inline error if the API returns HTTP 4xx before opening the stream.

**Verifiable**: "Try a sample" populates the text area and triggers submission; URL validation prevents blank or malformed submission.

---

### Task 29 — Graveyard page (`/graveyard`)
**Satisfies**: REQ-05, REQ-08, REQ-09, REQ-13, REQ-14

- Create `src/app/graveyard/page.tsx`.
- Consume the SSE stream from `/api/check-links`.
- Maintain result state in `useReducer`; handle `start`, `result`, `error`, and `done` events.
- Render `Epitaph` with live updates.
- Render `Tombstone` for `dead`/`timeout` results and `LinkRow` for `alive`/`redirected`.
- Group results: dead/timeout tombstones first, then alive/redirected rows, or in arrival order with section headers.
- Show a streaming progress indicator while `inProgress` is true.
- On stream error: show an error banner; keep partial results visible.
- `aria-live="polite"` region wrapping the result list for screen-reader announcements.

**Verifiable**: sample document submission populates the graveyard with at least one tombstone and one live row; epitaph updates as results arrive.

---

### Task 30 — Copy-all-fixes and patched document controls
**Satisfies**: REQ-11, REQ-12

- Add a "Copy all fixes" `CopyButton` to the graveyard page; visible only when `resurrected > 0`; copies `original → replacement` pairs.
- When input format was `markdown` or `html` and at least one link has been resurrected: show a "Download patched [Markdown/HTML]" button.
- On click: call `patchMarkdown` or `patchHtml` in the browser with the original source and the replacement map; trigger a file download via a `Blob` URL.
- Disable both buttons while `inProgress` is true.

**Verifiable**: "Copy all fixes" produces the expected plain-text list; download button triggers a file download containing the patched source.

---

## Phase 5 — Polish, accessibility, and limits

### Task 31 — Keyboard navigation audit and fixes
**Satisfies**: REQ-16

- Audit the full tab order on the home page and graveyard page.
- Ensure every interactive element is reachable, has a visible focus indicator, and has an accessible name.
- Add `aria-label` or `aria-describedby` where needed (e.g., copy buttons per tombstone, resurrect links).
- Confirm logical tab order: Dig form → results → epitaph → copy-all → download.

**Verifiable**: navigate the entire app using only Tab, Shift-Tab, and Enter without a mouse; no focus trap outside intended dialogs.

---

### Task 32 — ARIA landmarks and live regions
**Satisfies**: REQ-16

- Verify `<main>` wraps the primary content on each page.
- Add `role="region"` with `aria-label` for the tombstone list and the alive/redirected list.
- Confirm `aria-live="polite"` on the epitaph and streaming progress indicator.
- Add `role="status"` on the streaming in-progress banner.
- Test with a screen reader (NVDA or VoiceOver) or the browser accessibility tree.

**Verifiable**: browser accessibility tree shows correct landmark structure; live regions announce updates.

---

### Task 33 — Reduced-motion end-to-end verification
**Satisfies**: REQ-17

- Enable the Chrome DevTools `prefers-reduced-motion: reduce` override.
- Verify that no CSS transitions or animations play on the tombstone-rise, the streaming progress indicator, or any other animated element.
- Verify the global CSS `prefers-reduced-motion` reset is in place and applied.

**Verifiable**: with the override active, no animation frames are painted for any element; confirmed by visual inspection and the DevTools Animations panel.

---

### Task 34 — Contrast and theme accessibility audit
**Satisfies**: REQ-18, REQ-16

- Run a browser accessibility audit (Lighthouse or axe DevTools) on both pages.
- Fix any contrast failures: body text ≥ 4.5:1, large text ≥ 3:1 against the dark background.
- Confirm status (alive/dead/resurrected/lost) is never conveyed by color alone: each status has a text label and a non-color indicator (icon, pattern, or shape).
- Confirm no images, fonts, or sounds are used that require a commercial licence.

**Verifiable**: Lighthouse accessibility score ≥ 90; zero contrast errors from axe; each status readable in a grayscale screenshot.

---

### Task 35 — Input limits and politeness enforcement
**Satisfies**: REQ-15

- Confirm the 200-link cap is enforced in `extract/links.ts` and that the `capped` flag is surfaced to the user in the UI.
- Confirm the concurrency pools (10 for link checking, 5 for archive) are in place in the route handler.
- Confirm per-link (10 s) and per-archive (15 s) timeouts are set.
- Confirm all outbound requests include the descriptive `User-Agent` header.
- Add an integration test that sends a mock input with 201 links and verifies the route handler returns `capped: true` and processes exactly 200.

**Verifiable**: the new integration test passes; manual test with a large input shows the cap warning.

---

### Task 36 — Sample document and empty state polish
**Satisfies**: REQ-03

- Finalise the built-in sample document: at least 5 links, at least 2 known-dead URLs, covering plain-text, Markdown link syntax, and an HTML snippet to exercise all three extraction paths.
- Verify the "Try a sample" button is the first interactive element in the empty state and has an accessible label.
- Verify that after auto-submission the user lands on the graveyard page with real results (at least one tombstone).

**Verifiable**: clicking "Try a sample" on a fresh load produces a populated graveyard page with at least one tombstone card within 30 seconds.

---

### Task 37 — Error states and edge-case UI
**Satisfies**: REQ-01, REQ-02, REQ-13, REQ-14

- Verify and test the following UI error states:
  - Submitted URL returns non-2xx: inline error message with status code.
  - Extracted zero links: message "No links found in your input."
  - Stream connection lost mid-way: error banner with partial results preserved.
  - All links alive (zero tombstones): empty graveyard message "All links are alive — nothing to bury."
  - All links lost (zero snapshots): epitaph reflects this with "N lost for good."
- Confirm each state is accessible (not conveyed by color alone; announced to screen readers).

**Verifiable**: each error state can be triggered with a crafted input or by mocking the API, and the correct message appears.

---

### Task 38 — Final build and test run
**Satisfies**: all requirements

- Run `npm test` with coverage; confirm all test files pass.
- Run `npm run build`; confirm zero TypeScript errors and zero build warnings.
- Confirm no temporary or debug files remain in the repository.
- Review `src/lib/` to confirm no file exceeds ~150 lines (split if needed).
- Confirm route handlers are each under ~80 lines.

**Verifiable**: `npm test` exits zero; `npm run build` exits zero; `git status` shows only intentional tracked files.

---

## Phase 6 — Bugfix: stream parsing and submission hand-off

### Task 39 — SSE stream parser and shared event types ✅
**Satisfies**: REQ-14

- Create `src/lib/stream/events.ts` with typed payload shapes (`StartPayload`, `ResultPayload`, `DonePayload`, `ErrorPayload`, `ParsedStreamEvent`). Both the route handler and the graveyard page import from here.
- Create `src/lib/stream/sseParser.ts` exporting `parseSSEBuffer(buffer: string): ParseResult`. Splits on `\n\n`, extracts the SSE `event:` line (not a field inside the JSON), and returns typed `ParsedStreamEvent[]` plus a `remainder` for the next chunk.
- Create `tests/stream/sseParser.test.ts` with unit tests: single frame, multiple frames, frames split across chunks, split on `\n\n` boundary, missing `data:`, missing `event:`, malformed JSON, whitespace input, unknown event name, multi-call accumulation.

**Verifiable**: `npm test tests/stream` exits zero.

---

### Task 40 — Fix graveyard page stream consumption ✅
**Satisfies**: REQ-14, REQ-01

- Replace manual frame parsing in `src/app/graveyard/page.tsx` with `parseSSEBuffer`.
- Dispatch actions using the event name from the SSE `event:` line, not `parsed.event`.
- Move `sessionStorage` read from `useState` initializer to a `useEffect` that runs once on mount; delete the key only after the fetch request is sent; redirect to `/` if no submission is found.
- Split skipped links into their own "Not checked" collapsible section, separate from alive/redirected rows.

**Verifiable**: clicking "Try the sample document" on the home page populates the graveyard; refreshing `/graveyard` without a submission redirects to home.

---

### Task 41 — Tombstone degraded label and skipped section ✅
**Satisfies**: REQ-07, REQ-05

- Update degraded snapshot label in `Tombstone.tsx` to: "Best available copy, may not show the page".
- Skipped links appear in a dedicated "Not checked (N)" collapsible section with their reason, separate from alive links.

**Verifiable**: a degraded snapshot shows the plain prose label; skipped links are in their own section.

---

### Task 42 — Playwright E2E smoke test ✅
**Satisfies**: REQ-14, REQ-08, REQ-10

- Install `@playwright/test` as a dev dependency (chromium only).
- Create `playwright.config.ts`: chromium project, dev server via `webServer`, 30 s timeout.
- Create `tests/e2e/graveyard.spec.ts`:
  - Test 1: mock `/api/check-links` with a canned stream (1 alive, 1 dead+resurrected, 1 dead+lost); click "Try the sample document"; assert tombstones appear, epitaph shows "Here lie 3 links · 1 alive · 2 dead · 1 resurrected · 1 lost for good", "Copy archive link" exists on the resurrected stone.
  - Test 2: navigate directly to `/graveyard` without a submission; assert redirect to home.
- Add `"e2e": "playwright test"` npm script.

**Verifiable**: `npm run e2e` exits zero with both tests passing.
