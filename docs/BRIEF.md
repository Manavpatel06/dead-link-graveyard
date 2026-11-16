# Dead Link Graveyard: product brief

Entry for Kiroween 2026, Resurrection category. Built with Kiro.

## The problem
Links rot. A large share of links in older articles, papers, documentation and wikis now lead nowhere. Researchers, journalists, documentation maintainers and bloggers find out one broken link at a time, and fixing each one means a manual trip to the Internet Archive.

## The product
A web app that finds the dead links in a page or document and brings them back from the Internet Archive.

1. **Dig.** The user pastes a page URL, or pastes raw text / Markdown / HTML. The app extracts every http(s) link.
2. **Examine.** Each link is checked from the server and classified: alive, redirected, dead (4xx/5xx, DNS failure, connection refused), or timed out. Results stream in as they finish.
3. **Bury.** Every dead link becomes a tombstone in a graveyard view: the link text, the host, the cause of death (for example "404 Not Found"), and its dates from the archive: "first seen" (earliest capture) and "last seen alive" (latest capture with status 200).
4. **Resurrect.** For each tombstone the app finds the best Wayback Machine snapshot. Default: the latest capture that returned 200. If the source page has a known date, also offer the capture closest to that date. The user can open the archived copy.
5. **Mend.** The user gets fixes they can use: a copyable replacement URL per link, a "copy all fixes" list, and, when the input was pasted Markdown or HTML, a patched version of their document with dead links swapped for archive links.
6. **Epitaph.** A summary line: N links checked, N alive, N dead, N resurrected, N lost for good (no capture exists).

## Who it is for
People who maintain writing that outlives its links: docs maintainers, researchers, journalists, bloggers, Wikipedia editors.

## Tone and design
Halloween graveyard at dusk, but the spooky layer must serve the function, never obscure it. Tombstones are the result cards. A resurrected link visibly rises. It has to stay readable, keyboard accessible, and usable with reduced motion. No copyrighted art, fonts or music; CSS, SVG and system or open-licence fonts only.

## Technical constraints
- Next.js (App Router) with TypeScript, deployed on Vercel. No database; nothing is stored.
- Link checking and archive lookups run in server route handlers, never from the browser.
- Internet Archive: the availability API and the CDX API. Be a polite client: limited concurrency, timeouts, a descriptive User-Agent, graceful handling of archive timeouts and rate limits.
- Safety: the checker fetches user-supplied URLs, so it must refuse non-http(s) schemes and any host that resolves to a private, loopback, link-local or metadata address (SSRF protection), cap redirects, cap response size and never return fetched bodies to the browser.
- Limits: at most 200 links per dig, bounded concurrency, per-link timeout.
- Tests: unit tests for link extraction, classification, snapshot selection and document patching; property-based tests (fast-check) for extraction/patching round trips and for the URL safety filter.
- Open source under the MIT licence.

## Out of scope
Accounts, saved reports, crawling beyond the single page given, browser extensions.
