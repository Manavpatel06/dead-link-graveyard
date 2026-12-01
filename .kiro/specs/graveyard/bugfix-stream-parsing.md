# Bugfix: stream parsing and hand-off robustness

## Current behaviour

Navigating to `/graveyard` via "Try the sample document" shows "Here lie 0 links. 0 alive, 0 dead" and never updates. No tombstones appear, even though a direct POST to `/api/check-links` streams correct SSE frames.

## Expected behaviour

Tombstones appear as results stream in. The epitaph updates live. Resurrected stones show "Copy archive link". A page refresh of `/graveyard` either re-runs the dig or sends the user back to `/` with their input intact.

## Root causes

### 1 — SSE event name looked up in the wrong place

`graveyard/page.tsx` splits each SSE frame on `\n`, collects the `event:` line, then parses the `data:` line as JSON and switches on `parsed.event`. But the route handler emits the event name *only* on the SSE `event:` line; the JSON payload contains no `event` field — it is just `{ total, capped }`, `{ data: LinkResult }`, or `{ summary: EpitaphSummary }`. So `parsed.event` is always `undefined` and no action is ever dispatched.

Fix: use the already-extracted `event` string from the SSE `event:` line, not a field from the parsed JSON, to decide which action to dispatch.

### 2 — Session hand-off fragile under Strict Mode and on refresh

The submission is written to `sessionStorage` before `router.push('/graveyard')` and read (then immediately deleted) inside a `useState` initializer on the graveyard page. React Strict Mode invokes initializers twice in development; more critically, a hard refresh of `/graveyard` loses `sessionStorage` entirely, leaving an empty graveyard with no way out. The fix stores the submission in `sessionStorage` but does *not* delete it until the fetch begins successfully — and if nothing is found on load, redirects back to `/` immediately.

## Fix

1. Extract a pure `parseSSEChunk(chunk: string): ParsedFrame[]` function in `src/lib/stream/sseParser.ts`. Each `ParsedFrame` carries the event name string and the already-decoded data payload. The page imports this function and passes `event` directly to the dispatcher.

2. Define the shared stream event shapes in `src/lib/stream/events.ts`, re-exported from `src/lib/types.ts`. Both the route handler and the page import from this single file so the two sides cannot drift apart.

3. In `graveyard/page.tsx`, read `sessionStorage` in a `useEffect` (not `useState`) so it runs once after mount. If nothing is found, redirect to `/`. Delete the key only after the fetch request is sent successfully.

## Regression test

`tests/stream/sseParser.test.ts` — unit tests for `parseSSEChunk`:
- Complete single-event frame parsed correctly.
- Frame split across two chunks reassembled correctly.
- Multiple events in one chunk all returned.
- Frame missing `data:` line skipped.
- Empty/whitespace input returns empty array.

## Playwright E2E smoke test

`tests/e2e/graveyard.spec.ts` — mocks `/api/check-links` with a canned stream, clicks "Try the sample document", asserts tombstones appear, epitaph shows correct counts, and "Copy archive link" exists on a resurrected stone.
