# Structure: Dead Link Graveyard

## Folder layout

```
src/
  app/                        # Next.js App Router pages and layouts
    layout.tsx                # Root layout (fonts, global CSS)
    page.tsx                  # Home page (Dig input)
    graveyard/
      page.tsx                # Graveyard view (Examine → Bury → Resurrect → Mend → Epitaph)
    api/
      check-links/
        route.ts              # POST: validate input, stream link-check results
      archive/
        route.ts              # POST: fetch best Wayback snapshot for a URL
  components/                 # React components (UI only, no business logic)
    Tombstone.tsx             # Dead-link result card
    LinkRow.tsx               # Alive/redirected result row
    Epitaph.tsx               # Summary line component
    CopyButton.tsx            # Clipboard copy with feedback
    MotionWrapper.tsx         # Wraps animated elements; respects prefers-reduced-motion
  lib/                        # Pure functions, no Next.js/React imports
    extract/
      links.ts                # Extract http(s) URLs from plain text, Markdown, HTML
    check/
      classify.ts             # Classify a URL as alive/redirected/dead/timeout
      ssrf.ts                 # SSRF safety filter (scheme check + IP range rejection)
    archive/
      availability.ts         # Wayback availability API client
      cdx.ts                  # Wayback CDX API client
      select.ts               # Choose best snapshot given classification results
    patch/
      markdown.ts             # Swap dead links for archive URLs in Markdown source
      html.ts                 # Swap dead links for archive URLs in HTML source
    types.ts                  # Shared discriminated unions and result types

tests/                        # Vitest unit and property-based tests
  extract/
    links.test.ts
  check/
    classify.test.ts
    ssrf.test.ts
  archive/
    availability.test.ts
    cdx.test.ts
    select.test.ts
  patch/
    markdown.test.ts
    html.test.ts
```

## Naming conventions

- **Files**: `camelCase.ts` for modules, `PascalCase.tsx` for React components.
- **Route handlers**: one `route.ts` per directory; keep the file under ~80 lines by delegating to `src/lib`.
- **Tests**: mirror the `src/lib/` path under `tests/`, suffix `.test.ts`.
- **Types**: exported from `src/lib/types.ts`; no inline `type` declarations in component files for shared shapes.
- **CSS**: one `*.module.css` file per component, co-located in `src/components/`.

## Conventions

- Each file in `src/lib/` has one clear responsibility. Split when a file exceeds ~150 lines.
- No barrel `index.ts` files unless the directory exports three or more symbols used outside it.
- Environment variables are read in route handlers or a dedicated `src/lib/config.ts`; never in components.
