# Requirements: Dead Link Graveyard

## Functional requirements

---

### REQ-01 Input — Page URL

**User story**
As a documentation maintainer, I want to submit a public page URL so that the app fetches that page and extracts all links for me without my needing to copy the HTML manually.

**Acceptance criteria (EARS)**

- WHEN the user submits a valid `http://` or `https://` URL, THEN the system fetches the page from the server and passes the response body to the link extractor.
- WHEN the fetched page returns a non-2xx HTTP status, THEN the system displays an error message stating the URL and the status code, and does not proceed to link checking.
- WHEN the hostname in the submitted URL resolves to a private, loopback, link-local, or cloud-metadata address, THEN the system rejects the request before making any outbound connection and returns an error to the client.
- WHEN the submitted string is not a valid `http://` or `https://` URL, THEN the system displays an inline validation error and does not submit the form.

---

### REQ-02 Input — Pasted text, Markdown, or HTML

**User story**
As a blogger, I want to paste my raw Markdown or HTML into a text area so that the app extracts all links and later gives me a patched copy of my document.

**Acceptance criteria (EARS)**

- WHEN the user pastes or types content into the text area and submits, THEN the system passes that text to the link extractor.
- WHEN the pasted content is non-empty, THEN the system accepts it regardless of format (plain text, Markdown, HTML).
- WHEN both the URL field and the text area are empty, THEN the system does not allow submission and shows a prompt to provide input.
- WHEN both the URL field and the text area contain values, THEN the system uses only the URL field and ignores the text area, and informs the user of this choice.

---

### REQ-03 Sample document (empty-state shortcut)

**User story**
As a first-time visitor, I want to try the app immediately without finding test content myself.

**Acceptance criteria (EARS)**

- WHEN no input has been entered and the page is in its empty state, THEN a "Try a sample" button is visible.
- WHEN the user activates the "Try a sample" button, THEN the text area is populated with a built-in sample document containing a mix of alive and dead links, and the form is submitted automatically.
- The sample document MUST contain at least five links spanning multiple domains, with at least two links that are known or likely to be dead.

---

### REQ-04 Link extraction

**User story**
As a user, I want all `http(s)` links in my input to be found and de-duplicated so that each link is checked only once.

**Acceptance criteria (EARS)**

- WHEN the input contains multiple occurrences of the same URL, THEN the system checks that URL only once and maps every occurrence back to the single result.
- WHEN the input is plain text, THEN the system extracts bare URLs (e.g., `https://example.com`).
- WHEN the input is Markdown, THEN the system extracts URLs from `[text](url)` link syntax, `<url>` autolinks, and bare URLs.
- WHEN the input is HTML, THEN the system extracts `href` values from `<a>` tags and `src`/`href` values from other resource tags that carry `http(s)` URLs.
- WHEN extraction finds more than 200 unique URLs, THEN the system caps the list at 200, informs the user of the cap, and proceeds with the first 200 found.
- WHEN extraction finds zero URLs, THEN the system displays a message stating no links were found and does not proceed to link checking.
- The extractor MUST NOT return `javascript:`, `mailto:`, `ftp:`, data URIs, or other non-http(s) URLs.

---

### REQ-05 Link checking and classification

**User story**
As a user, I want to know the status of each link so I can see which ones are broken.

**Acceptance criteria (EARS)**

- WHEN a link returns a 2xx status after all redirects, THEN it is classified as **alive**.
- WHEN a link returns a 3xx that is not followed to a 2xx (redirect chain > 5 hops, or final target is non-2xx), THEN it is classified as **redirected** with the final destination URL recorded.
- WHEN a link returns a 4xx or 5xx status, THEN it is classified as **dead** with the HTTP status code recorded.
- WHEN a DNS lookup fails or the connection is refused, THEN the link is classified as **dead** with the cause recorded (e.g., "DNS failure", "Connection refused").
- WHEN a link does not respond within the per-link timeout (10 seconds), THEN it is classified as **timed out**.
- WHEN a link with a non-trivial path redirects to the root or near-root of a different registrable domain (e.g., `http://www.geocities.com/SiliconValley/Heights/1234/` → `https://www.yahoo.com/`), THEN it is classified as **dead** with cause "Redirects to an unrelated home page". Same-site redirects (http→https, www changes, trailing slash, path changes on the same registrable domain) remain **redirected**.
- WHILE link checking is in progress, THEN each result MUST stream to the browser as soon as it is available, not batched at the end.
- Link checking MUST NOT exceed 10 concurrent outbound requests at any time.
- The checker MUST follow redirects up to a maximum of 5 hops; beyond that the final redirect target is recorded without following further.
- The checker MUST read only status and headers; it MUST NOT buffer or return response bodies to the browser.

---

### REQ-06 SSRF protection

**User story**
As an operator, I want every user-supplied URL to be validated before the server fetches it so that the server cannot be used to probe internal infrastructure.

**Acceptance criteria (EARS)**

- WHEN a URL has a scheme other than `http` or `https`, THEN the system rejects it without making any network connection.
- WHEN the resolved IP address of the URL hostname falls in any of the following ranges, THEN the system classifies the link as **skipped** (not dead) with a plain reason such as "Private or local address, not checked": `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`, `169.254.0.0/16`, `::1/128`, `fc00::/7`, and the standard AWS (`169.254.169.254`), GCP (`metadata.google.internal`), and Azure (`169.254.169.254`) metadata addresses.
- WHEN a link is classified as **skipped**, THEN it is NOT sent to the archive lookup, NOT shown as a tombstone, and IS counted separately in the summary.
- WHEN a redirect leads to an address that would be rejected by the above rules, THEN the system stops following the redirect and classifies the link as **dead**.
- WHEN a URL passes the SSRF check, THEN the check result MUST be re-validated after each redirect.

---

### REQ-07 Wayback Machine snapshot lookup

**User story**
As a user, I want the app to find an archived copy of each dead link so that I have a replacement URL I can use.

**Acceptance criteria (EARS)**

- WHEN a link is classified as dead, THEN the system queries the Wayback Machine for snapshots of that URL.
- WHEN at least one snapshot with status 200 exists, THEN the system selects the **latest** snapshot with status 200 as the default replacement URL. Captures with 4xx or 5xx status are NEVER offered as the default.
- WHEN no 200 snapshot exists but a non-4xx/5xx snapshot exists (e.g. a 301 or 302), THEN the system MAY use it as a degraded fallback, flagged with `degraded: true` and the actual status, so the UI can label it "best available, may not show the page".
- WHEN the only captures have 4xx or 5xx status, THEN the link is marked as **lost** (no capture).
- WHEN the source of the input was a URL with a known fetch date, THEN the system also surfaces the snapshot **closest in time** to that date as an alternative, if it differs from the default.
- WHEN no snapshot exists in the Wayback Machine for a dead URL, THEN the link is marked as **lost** (no capture).
- WHEN the archive API returns a rate-limit or server error response, THEN the system retries up to 2 times with exponential back-off before marking the link as lost.
- Archive lookups MUST NOT exceed 5 concurrent requests at any time.
- Each archive lookup MUST time out after 15 seconds.
- The system MUST send a descriptive `User-Agent` header on all Wayback Machine requests (e.g., `dead-link-graveyard/1.0 (+https://github.com/…)`).
- The system MUST use the Wayback availability API as the primary path and the CDX API as the fallback when the availability API returns no usable snapshot.

---

### REQ-08 Tombstone cards (Bury)

**User story**
As a user, I want each dead link shown as a tombstone so I can quickly see what died and why.

**Acceptance criteria (EARS)**

- WHEN a link is classified as dead, THEN a tombstone card MUST display: the original URL (or its link text if the input was Markdown/HTML and link text is available), the hostname, the cause of death, the earliest archive capture date ("first seen"), and the latest archive capture with status 200 ("last seen alive").
- WHEN no archive capture exists for the dead link, THEN the tombstone MUST indicate "No capture found" in place of archive dates.
- WHEN a snapshot has been found, THEN the tombstone MUST include a "Resurrect" action to open the archived URL in a new tab.
- WHEN a snapshot has been found, THEN the tombstone MUST include a "Copy" action to copy the replacement URL to the clipboard.
- WHEN the snapshot is degraded (no 200 capture, only a non-4xx/5xx fallback), THEN the tombstone MUST label it "Best available — may not show the page" rather than presenting it as a confirmed working copy.
- WHEN the resurrect animation plays, THEN it MUST be suppressed or replaced with a fade when `prefers-reduced-motion: reduce` is active.

---

### REQ-09 Alive and redirected link rows

**User story**
As a user, I want to see alive and redirected links too so I have a complete picture.

**Acceptance criteria (EARS)**

- WHEN a link is classified as alive, THEN it appears in a non-tombstone row showing the URL and "alive" status.
- WHEN a link is classified as redirected, THEN it appears in a row showing the original URL, "redirected" status, and the final destination URL.
- WHEN a link is classified as timed out, THEN it appears in a tombstone card with cause "Timed out".
- Alive/redirected rows MUST be visually distinct from tombstone cards.

---

### REQ-10 Fixes — per-link copy

**User story**
As a user, I want to copy a single replacement URL with one click so I can patch one reference quickly.

**Acceptance criteria (EARS)**

- WHEN a tombstone has a resurrected URL, THEN a "Copy" button copies that URL to the clipboard.
- WHEN the copy succeeds, THEN the button shows a brief "Copied!" confirmation before returning to its default label.
- WHEN the clipboard API is unavailable, THEN the button falls back to selecting a visible text field containing the URL.

---

### REQ-11 Fixes — copy all

**User story**
As a user, I want to copy all replacement URLs at once so I can apply them in bulk.

**Acceptance criteria (EARS)**

- WHEN at least one dead link has been resurrected, THEN a "Copy all fixes" button is visible.
- WHEN the user activates "Copy all fixes", THEN the clipboard receives a plain-text list of `original_url → replacement_url` pairs, one per line, for every resurrected link.
- WHEN no links have been resurrected, THEN the "Copy all fixes" button is absent or disabled.

---

### REQ-12 Fixes — patched document

**User story**
As a blogger editing Markdown, I want a patched copy of my document with dead links replaced by archive URLs so I can apply fixes in one paste.

**Acceptance criteria (EARS)**

- WHEN the input was pasted Markdown, THEN a "Download patched Markdown" action is available after resurrection completes (or when archive lookups for all dead links have resolved).
- WHEN the input was pasted HTML, THEN a "Download patched HTML" action is available.
- WHEN the user activates the download action, THEN the browser downloads a file containing the original document with every resurrected dead link replaced by its archive URL; non-dead links and links with no archive copy are left unchanged.
- WHEN the input was a URL or plain text, THEN no patched document is offered.
- The patched document MUST be byte-for-byte identical to the original except at the replaced link positions.

---

### REQ-13 Epitaph summary

**User story**
As a user, I want a summary of the results so I can see the overall health of my document at a glance.

**Acceptance criteria (EARS)**

- WHEN all link checks and archive lookups have completed, THEN an epitaph line MUST be displayed showing: total links checked, count alive, count dead, count resurrected (dead + archive found), count lost (dead + no archive), count skipped (SSRF-rejected or otherwise not checked).
- WHEN link checking is still in progress, THEN a running count MUST be shown and updated as results arrive.
- WHEN the counts change during streaming, THEN the epitaph MUST update without a full page reload.

---

### REQ-14 Streaming results

**User story**
As a user, I want results to appear as each link is checked so I am not waiting on a spinner for the full batch.

**Acceptance criteria (EARS)**

- WHEN link checking begins, THEN the browser MUST start receiving results before all links have been checked.
- WHEN the server sends a result for a link, THEN the UI MUST render that result immediately without waiting for the remaining links.
- WHEN the stream ends, THEN the UI MUST transition from "in progress" to "complete" state.
- WHEN the network connection is lost during streaming, THEN the UI MUST show an error and display whatever partial results were received.

---

### REQ-15 Limits and politeness

**User story**
As an operator, I want hard limits on concurrency and input size so the app cannot be used to overwhelm external servers.

**Acceptance criteria (EARS)**

- The system MUST reject any input that yields more than 200 unique links after de-duplication.
- The system MUST NOT send more than 10 concurrent link-check requests.
- The system MUST NOT send more than 5 concurrent Wayback Machine requests.
- Each link-check request MUST time out after 10 seconds.
- Each Wayback Machine request MUST time out after 15 seconds.
- The system MUST include a descriptive `User-Agent` on all outbound requests.

---

### REQ-16 Accessibility

**User story**
As a keyboard-only user, I want to navigate and use all features without a mouse.

**Acceptance criteria (EARS)**

- All interactive controls MUST be reachable by keyboard (Tab/Shift-Tab) in a logical order.
- All interactive controls MUST have visible focus indicators.
- All images and icons that convey meaning MUST have accessible text alternatives.
- The graveyard view MUST use appropriate ARIA landmark roles (`main`, `region`, `status`).
- Live result updates MUST be announced to screen readers via an `aria-live` region.
- Color MUST NOT be the sole means of conveying link status (alive/dead/resurrected/lost).

---

### REQ-17 Reduced motion

**User story**
As a user with vestibular sensitivity, I want animations to be suppressed so the app does not trigger discomfort.

**Acceptance criteria (EARS)**

- WHEN `prefers-reduced-motion: reduce` is active, THEN all CSS transitions and animations MUST be disabled or replaced with instant state changes.
- WHEN `prefers-reduced-motion: reduce` is active, THEN the tombstone-rise animation on resurrection MUST NOT play.
- The reduced-motion media query MUST be applied in CSS, not only in JavaScript.

---

### REQ-18 Theme and visual design

**User story**
As a user, I want the Halloween graveyard theme to be atmospheric without hiding the information I need.

**Acceptance criteria (EARS)**

- The UI MUST use a Halloween graveyard-at-dusk visual theme (dark background, tombstone shapes, atmospheric palette).
- All text MUST meet WCAG AA contrast ratios (4.5:1 for body text, 3:1 for large text).
- No copyrighted fonts, images, or sounds MAY be used; only system fonts, open-licence fonts, CSS, and SVG.
- The theme MUST NOT hide or obscure any functional information (URLs, status labels, error messages).
