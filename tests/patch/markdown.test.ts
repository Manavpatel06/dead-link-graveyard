import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { patchMarkdown } from '@/lib/patch/markdown';
import { extractLinks } from '@/lib/extract/links';

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('patchMarkdown – basic replacements', () => {
  it('replaces a single [text](url) link', () => {
    const source = 'See [example](https://old.example.com) for details.';
    const r = patchMarkdown(
      source,
      new Map([['https://old.example.com', 'https://archive.org/web/old']]),
    );
    expect(r).toBe('See [example](https://archive.org/web/old) for details.');
  });

  it('replaces multiple links', () => {
    const source =
      '[A](https://a.example.com) and [B](https://b.example.com)';
    const r = patchMarkdown(
      source,
      new Map([
        ['https://a.example.com', 'https://archive.org/a'],
        ['https://b.example.com', 'https://archive.org/b'],
      ]),
    );
    expect(r).toContain('https://archive.org/a');
    expect(r).toContain('https://archive.org/b');
    expect(r).not.toContain('https://a.example.com');
    expect(r).not.toContain('https://b.example.com');
  });

  it('leaves non-matching URLs unchanged', () => {
    const source = '[Link](https://keep.example.com)';
    const r = patchMarkdown(
      source,
      new Map([['https://replace.example.com', 'https://archive.org/x']]),
    );
    expect(r).toBe(source);
  });

  it('handles both [text](url) and bare URL forms in the same document', () => {
    const source =
      '[Named](https://named.example.com) and https://bare.example.com end.';
    const r = patchMarkdown(
      source,
      new Map([
        ['https://named.example.com', 'https://archive.org/named'],
        ['https://bare.example.com', 'https://archive.org/bare'],
      ]),
    );
    expect(r).toContain('https://archive.org/named');
    expect(r).toContain('https://archive.org/bare');
  });

  it('empty replacements map returns source unchanged', () => {
    const source = '[Link](https://example.com)';
    expect(patchMarkdown(source, new Map())).toBe(source);
  });

  it('replaces autolink <url> form', () => {
    const source = 'See <https://old.example.com> for info.';
    const r = patchMarkdown(
      source,
      new Map([['https://old.example.com', 'https://archive.org/old']]),
    );
    expect(r).toContain('https://archive.org/old');
    expect(r).not.toContain('https://old.example.com');
  });
});

describe('patchMarkdown – bytes outside replaced spans', () => {
  it('preserves surrounding text exactly', () => {
    const source = 'prefix https://old.example.com suffix';
    const r = patchMarkdown(
      source,
      new Map([['https://old.example.com', 'https://new.example.com']]),
    );
    expect(r.startsWith('prefix ')).toBe(true);
    expect(r.endsWith(' suffix')).toBe(true);
  });
});

// ── Property-based tests ──────────────────────────────────────────────────────

/**
 * Generates a Markdown document containing [text](url) links.
 * Uses only well-formed http URLs to avoid normalisation surprises.
 */
const mdDocumentArb = fc
  .array(
    fc.record({
      text: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => !s.includes(']') && !s.includes('[')),
      host: fc
        .stringMatching(/^[a-z]{3,8}$/)
        .map((s) => `${s}.example.com`),
      path: fc
        .stringMatching(/^\/[a-z]{0,8}$/)
        .map((p) => (p === '/' ? '' : p)),
    }),
    { minLength: 1, maxLength: 10 },
  )
  .map((links) => {
    const doc = links
      .map((l) => `[${l.text}](https://${l.host}${l.path})`)
      .join(' ');
    const urls = links.map((l) => `https://${l.host}${l.path}`);
    return { doc, urls };
  });

describe('patchMarkdown – property-based', () => {
  it('round-trip: extract → patch → re-extract yields same URL set', () => {
    fc.assert(
      fc.property(mdDocumentArb, ({ doc, urls }) => {
        // Build replacement map: each URL → a unique archive URL
        const replacements = new Map<string, string>();
        const uniqueUrls = [...new Set(urls)];
        uniqueUrls.forEach((u, i) => {
          replacements.set(u, `https://web.archive.org/web/2020010100000${i}/${u}`);
        });

        const patched = patchMarkdown(doc, replacements);
        const reExtracted = extractLinks(patched, 'markdown');

        // All replacement URLs (values) should appear in the re-extracted set
        const reExtractedUrls = new Set(reExtracted.links.map((l) => l.url));
        for (const archiveUrl of replacements.values()) {
          if (!reExtractedUrls.has(archiveUrl)) return false;
        }
        // None of the original dead URLs should remain
        for (const origUrl of replacements.keys()) {
          if (reExtractedUrls.has(origUrl)) return false;
        }
        return true;
      }),
    );
  });

  it('idempotence: patching twice with the same map equals patching once', () => {
    fc.assert(
      fc.property(mdDocumentArb, ({ doc, urls }) => {
        const replacements = new Map<string, string>();
        [...new Set(urls)].forEach((u, i) => {
          replacements.set(u, `https://web.archive.org/web/2020010100000${i}/${u}`);
        });

        const once = patchMarkdown(doc, replacements);
        // Build a second replacement map using the archive URLs as keys,
        // but mapping to themselves (so second patch is effectively a no-op
        // that tests idempotence of the replaced document).
        const once2 = patchMarkdown(once, replacements);
        return once === once2;
      }),
    );
  });
});
