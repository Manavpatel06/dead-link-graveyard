# Tech: Dead Link Graveyard

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router), TypeScript strict mode |
| Deployment | Vercel (serverless functions) |
| Styling | CSS modules + SVG; no CSS-in-JS runtime |
| Testing | Vitest + fast-check |
| Database | None — nothing is persisted |
| Licence | MIT |

## Architecture rules

- **Server-only fetching.** Link checking and all Internet Archive lookups happen in Next.js route handlers. The browser never fetches external URLs.
- **Streaming results.** The examine step streams classifications back to the client as each link resolves, using a streaming Response or Server-Sent Events from a route handler.
- **No database.** State lives only in the browser session. Nothing is written to disk or any store.

## SSRF protection (required on every outbound fetch)

Before fetching any user-supplied URL:
1. Reject non-http(s) schemes.
2. Resolve the hostname and reject any address that falls in a private, loopback, link-local, or cloud-metadata range (10.x, 172.16–31.x, 192.168.x, 127.x, 169.254.x, ::1, fc00::/7, and the AWS/GCP/Azure metadata IPs).
3. Cap redirects (max 5).
4. Cap response size (read only the status and headers for link checking; do not return response bodies to the browser).

## Coding conventions

- **Small pure functions in `src/lib/`** with no Next.js or React imports. Each function takes plain inputs and returns plain outputs so it can be unit-tested without a framework.
- **Route handlers are thin.** They validate input, call `src/lib` functions, and format the response. Business logic stays in `src/lib`.
- **No `any`.** TypeScript strict mode is on; use `unknown` and narrow explicitly.
- **Typed results instead of thrown errors across module boundaries.** Functions return `{ ok: true; value: T } | { ok: false; error: string }` (or an equivalent discriminated union) rather than throwing. Throw only for truly unrecoverable programmer errors.
- **Small files.** One clear responsibility per file; split when a file grows past ~150 lines.
- **Tests live in `tests/`** mirroring the `src/lib/` path they cover. Property-based tests (fast-check) are required for link extraction, URL safety filtering, and document patching round-trips.
