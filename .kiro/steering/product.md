# Product: Dead Link Graveyard

Kiroween 2026, Resurrection category.

## What it is

A web app that finds broken links in a page or document and retrieves archived copies from the Wayback Machine. The user gets working replacement URLs and, when the input was Markdown or HTML, a patched version of their document.

## Who it is for

People who maintain writing that outlives its links: documentation maintainers, researchers, journalists, bloggers, Wikipedia editors.

## The six-step flow

1. **Dig** — User pastes a page URL or raw text/Markdown/HTML. The app extracts every http(s) link.
2. **Examine** — Each link is checked server-side and classified: alive, redirected, dead (4xx/5xx, DNS failure, connection refused), or timed out. Results stream in as they finish.
3. **Bury** — Dead links appear as tombstone cards showing: link text, host, cause of death (e.g. "404 Not Found"), first seen (earliest archive capture), last seen alive (latest capture with status 200).
4. **Resurrect** — For each tombstone the app finds the best Wayback Machine snapshot. Default: latest capture that returned 200. If the source page has a known date, also offer the capture closest to that date.
5. **Mend** — The user receives: a copyable replacement URL per link, a "copy all fixes" button, and (for Markdown/HTML input) a patched document with dead links swapped for archive URLs.
6. **Epitaph** — Summary line: N links checked, N alive, N dead, N resurrected, N lost for good (no capture exists).

## Tone and design rules

- Theme is a Halloween graveyard at dusk. The spooky layer must serve the function, never obscure it.
- Tombstones are the result cards. Resurrected links visibly rise.
- Keyboard accessible throughout. Reduced-motion support is required (respect `prefers-reduced-motion`).
- No copyrighted art, fonts, or music. CSS, SVG, and system or open-licence fonts only.

## Out of scope

Accounts, saved reports, crawling beyond the single submitted page, browser extensions.

## Limits (enforced by the app)

- Maximum 200 links per dig.
- Bounded concurrency for link checking and archive lookups.
- Per-link timeout.
