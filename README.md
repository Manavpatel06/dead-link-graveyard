# Dead Link Graveyard

Paste a page URL or a chunk of text, Markdown, or HTML. The app extracts every `http(s)` link, checks each one, and buries the dead ones as headstones in a graveyard. For each dead link it finds the closest working snapshot in the Wayback Machine, so you can copy the replacement URL, download a patched copy of your document, or use "Copy all fixes" to get every replacement at once.

**Live:** https://dead-link-graveyard-three.vercel.app

---

## How it decides a link is dead

A link is dead when it returns a 4xx or 5xx status code, fails DNS resolution, or refuses the connection. A link that redirects to the root of an unrelated domain — the classic "this geocities page now points to yahoo.com" pattern — is also marked dead with the cause "Redirects to an unrelated home page". Same-site redirects (http→https, www changes, trailing slash normalisation) count as alive.

Addresses that resolve to private ranges (10.x, 172.16–31.x, 192.168.x, 127.x), loopback, link-local, or the AWS/GCP/Azure metadata IPs are skipped rather than checked, so the server cannot be used to probe internal infrastructure. Skipped links appear in a separate count.

Soft 404s — pages that serve a 200 response for a missing path — count as alive. The app reads status codes and headers only; it does not interpret page content.

---

## How it picks the archive copy

For each dead link the app queries the Wayback Machine's CDX API for a snapshot with status 200. If one exists, the latest is the default replacement. If no clean snapshot exists, the app falls back to any non-4xx/5xx capture and flags it "Best available — may not show the page". If the only captures returned 4xx or 5xx, the link is marked lost. Each tombstone also shows first seen (earliest capture of any status) and last seen alive (latest capture returning 200), so you know how long a link was live and when it went dark.

---

## "Copy all fixes" and patched documents

When at least one dead link has been resurrected, a "Copy all fixes" button produces a plain-text list of `original_url → archive_url` pairs, one per line.

When the input was pasted Markdown or HTML, a "Download mended document" button is also available. The downloaded file is byte-for-byte identical to your input except at the replaced link positions — whitespace, formatting, and non-dead links are untouched.

---

## How Kiro was used

**Specs in `.kiro/specs/graveyard/`**

- `requirements.md` — 18 formal requirements in EARS notation covering input handling, link extraction, classification, SSRF protection, archive lookup, tombstone display, keyboard accessibility, and reduced-motion support. Kiro used these to verify that the implementation covered every case before marking each task done.
- `design.md` — Architecture doc: module boundaries, shared TypeScript types, the SSRF algorithm, the SSE streaming contract, snapshot selection algorithm, and document patching strategy. Kiro followed this as the authoritative contract between route handlers and UI.
- `design-ui.md` — UI-specific design spec that the stonemason agent worked from.
- `tasks.md` — Build order: lib modules and tests first, route handlers second, UI third, polish last. Kiro worked through these in sequence so each task's dependencies were already tested.
- `bugfix-stream-parsing.md` — A focused spec written after the graveyard page showed "0 links" despite the API streaming correctly. It identified the root cause (the SSE frame parser was looking for `parsed.event` on the JSON payload rather than the SSE `event:` line), specified the fix, and listed acceptance criteria. Kiro implemented the fix and added a regression test.

**Steering files in `.kiro/steering/`**

- `product.md` — What the app does, who it's for, the six-step flow (Dig → Examine → Bury → Resurrect → Mend → Epitaph), and the limits (200 links, bounded concurrency, per-link timeouts).
- `tech.md` — Stack (Next.js App Router, TypeScript strict, CSS modules, Vitest, no database), architecture rules (server-only fetching, SSE streaming, no third-party state manager), and coding conventions (typed results instead of thrown errors, small pure functions in `src/lib/`).
- `structure.md` — Folder layout, naming conventions, and the rule that route handlers stay thin by delegating to `src/lib`.
- `archive-api.md` — Wayback Machine API usage: availability endpoint shape, CDX endpoint parameters, rate-limit behaviour, and the User-Agent requirement. Kiro used this to implement the archive client without guessing at the API contract.
- `design-direction.md` — Visual design rules: the woodcut churchyard palette (six named colours, no others), the two typefaces (IM Fell English for inscriptions, Atkinson Hyperlegible for everything operational), headstones as SVG shapes on a hillside, and the rule that every visual difference between stones must encode something about the link.

**Stonemason agent in `.kiro/agents/stonemason.json`**

A custom agent definition that scopes the interface design role. It pre-loads the design direction and product steering files, restricts the agent to `src/components/` and page styles, and carries the instruction to plan before coding, never use lorem ipsum, draw illustration as inline SVG, and critique the work at arm's length before finishing. The interface redesign and the layout passes after it were run as the stonemason agent.

**Agent hooks in `.kiro/agents/stonemason.json`**

The stonemason agent carries two hooks, checked with `kiro-cli agent validate`:

- `postToolUse` on `fs_write`: runs `npm run typecheck` after every file the agent writes, so a type error surfaces in the same turn that caused it.
- `stop`: runs the full Vitest suite when the agent finishes a turn, so a design pass cannot quietly break extraction, classification, archive lookup or patching.

---

## Run locally

```
npm install
npm run dev
```

Open http://localhost:3000.

```
npm test          # Vitest unit tests
npm run e2e       # Playwright end-to-end tests (requires a running dev server)
npm run typecheck # TypeScript, no emit
npm run lint      # ESLint
npm run build     # Production build
```

---

## Limits

- Sites that return 200 for every path (soft 404s) count as alive. The app cannot distinguish "page exists" from "page returns 200".
- The Wayback Machine can be slow or rate-limited. The app retries twice with back-off and marks a link lost if the archive API does not respond in time. The archive snapshot you receive may not render perfectly — JavaScript-heavy pages in particular often break in archived form.
- Maximum 200 links per submission. If your document has more, the first 200 are checked and you are told.

---

## Licence

MIT
