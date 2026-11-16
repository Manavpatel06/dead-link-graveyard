---
inclusion: fileMatch
fileMatchPattern: "src/lib/archive/**"
---

# Internet Archive API: usage rules

## Availability endpoint

Checks whether a URL has a Wayback Machine snapshot near a given date.

```
GET https://archive.org/wayback/available?url=<url>&timestamp=<YYYYMMDD>
```

- `timestamp` is optional. Omit it to get the most recent snapshot.
- Response is JSON: `{ archived_snapshots: { closest: { url, timestamp, status, available } } }`.
- An empty `archived_snapshots` object means no capture exists — treat this as `"unknown"`, not `"dead"`.

## CDX endpoint

Searches the capture index. Use this to find first-seen and last-seen-alive dates, or to pick a snapshot closest to a target date.

```
GET https://web.archive.org/cdx/search/cdx
  ?url=<url>
  &output=json
  &fl=timestamp,statuscode,original
  &filter=statuscode:200
  &limit=<N>
```

Key parameters:

| Parameter | Purpose |
|---|---|
| `output=json` | Returns a JSON array of arrays (first row is field names). |
| `fl` | Comma-separated field list. Always include `timestamp` and `statuscode`. |
| `filter=statuscode:200` | Restrict to captures that returned HTTP 200. |
| `limit=1` | Earliest capture (CDX is chronological). |
| `limit=-1` | Latest capture (negative limit reverses order and takes the first result). |
| `from` / `to` | Narrow the date range (format: `YYYYMMDD`). |

An empty result array (only the header row, or a truly empty array) means no matching capture — treat as `"unknown"`.

## Replay URL

To link to or verify a specific snapshot:

```
https://web.archive.org/web/<timestamp>/<original-url>
```

`timestamp` is the 14-digit value from CDX (`YYYYMMDDHHmmss`). Use the exact timestamp returned by the API, not an approximate one, to avoid Wayback redirect overhead.

## Polite client rules (all must be followed)

- **User-Agent**: always send a descriptive string, e.g. `dead-link-graveyard/1.0 (https://github.com/your-repo; link-checker)`.
- **Timeout**: set a per-request timeout (suggested: 10 s). Do not hang indefinitely.
- **Concurrency**: limit simultaneous Archive requests to 2. Link-checking and archive lookups share a single concurrency pool.
- **Error handling**: HTTP 5xx, network timeout, or malformed JSON from the Archive is treated as `"unknown"` (not as a confirmed absence of a capture). Surface this distinction in the result type.
- **No retries on 429**: if the Archive rate-limits the request, record the link as `"unknown"` and move on. Do not retry in a tight loop.
- **No body reads**: for archive availability checks you only need the JSON metadata response. Never pipe large archived page bodies back to the browser.
