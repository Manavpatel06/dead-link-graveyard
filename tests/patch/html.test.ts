import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { patchHtml } from '@/lib/patch/html';
import { extractLinks } from '@/lib/extract/links';

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('patchHtml – href replacement', () => {
  it('replaces an href attribute value', () => {
    const source = '<a href="https://old.example.com">link</a>';
    const r = patchHtml(
      source,
      new Map([['https://old.example.com', 'https://archive.org/old']]),
    );
    expect(r).toBe('<a href="https://archive.org/old">link</a>');
  });

  it('leaves non-matching href unchanged', () => {
    const source = '<a href="https://keep.example.com">link</a>';
    const r = patchHtml(
      source,
      new Map([['https://replace.example.com', 'https://archive.org/x']]),
    );
    expect(r).toBe(source);
  });
});

describe('patchHtml – src replacement', () => {
  it('replaces a src attribute value', () => {
    const source = '<img src="https://old.example.com/img.png">';
    const r = patchHtml(
      source,
      new Map([['https://old.example.com/img.png', 'https://archive.org/img']]),
    );
    expect(r).toBe('<img src="https://archive.org/img">');
  });
});

describe('patchHtml – mixed attributes', () => {
  it('replaces both href and src in the same document', () => {
    const source =
      '<a href="https://a.example.com">A</a>' +
      '<img src="https://b.example.com/img.png">';
    const r = patchHtml(
      source,
      new Map([
        ['https://a.example.com', 'https://archive.org/a'],
        ['https://b.example.com/img.png', 'https://archive.org/b'],
      ]),
    );
    expect(r).toContain('https://archive.org/a');
    expect(r).toContain('https://archive.org/b');
    expect(r).not.toContain('https://a.example.com');
    expect(r).not.toContain('https://b.example.com');
  });

  it('handles single-quoted attributes', () => {
    const source = "<a href='https://old.example.com'>link</a>";
    const r = patchHtml(
      source,
      new Map([['https://old.example.com', 'https://archive.org/old']]),
    );
    expect(r).toContain('https://archive.org/old');
  });
});

describe('patchHtml – edge cases', () => {
  it('empty replacements map returns source unchanged', () => {
    const source = '<a href="https://example.com">link</a>';
    expect(patchHtml(source, new Map())).toBe(source);
  });

  it('preserves surrounding HTML exactly', () => {
    const source = '<div class="x"><a href="https://old.example.com">link</a></div>';
    const r = patchHtml(
      source,
      new Map([['https://old.example.com', 'https://archive.org/old']]),
    );
    expect(r.startsWith('<div class="x"><a href="')).toBe(true);
    expect(r.endsWith('">link</a></div>')).toBe(true);
  });
});

// ── Property-based tests ──────────────────────────────────────────────────────

/**
 * Generates an HTML document with <a href="url"> links.
 */
const htmlDocumentArb = fc
  .array(
    fc.record({
      text: fc.string({ minLength: 1, maxLength: 20 }).filter(
        (s) => !s.includes('<') && !s.includes('>') && !s.includes('"'),
      ),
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
      .map((l) => `<a href="https://${l.host}${l.path}">${l.text}</a>`)
      .join('\n');
    const urls = links.map((l) => `https://${l.host}${l.path}`);
    return { doc, urls };
  });

describe('patchHtml – property-based', () => {
  it('round-trip: extract → patch → re-extract yields same URL set', () => {
    fc.assert(
      fc.property(htmlDocumentArb, ({ doc, urls }) => {
        const replacements = new Map<string, string>();
        const uniqueUrls = [...new Set(urls)];
        uniqueUrls.forEach((u, i) => {
          replacements.set(
            u,
            `https://web.archive.org/web/2020010100000${i}/${u}`,
          );
        });

        const patched = patchHtml(doc, replacements);
        const reExtracted = extractLinks(patched, 'html');
        const reExtractedUrls = new Set(reExtracted.links.map((l) => l.url));

        // All replacement archive URLs should be found in the re-extracted set
        for (const archiveUrl of replacements.values()) {
          if (!reExtractedUrls.has(archiveUrl)) return false;
        }
        // None of the original URLs should remain
        for (const origUrl of replacements.keys()) {
          if (reExtractedUrls.has(origUrl)) return false;
        }
        return true;
      }),
    );
  });

  it('idempotence: patching twice with the same map equals patching once', () => {
    fc.assert(
      fc.property(htmlDocumentArb, ({ doc, urls }) => {
        const replacements = new Map<string, string>();
        [...new Set(urls)].forEach((u, i) => {
          replacements.set(
            u,
            `https://web.archive.org/web/2020010100000${i}/${u}`,
          );
        });

        const once = patchHtml(doc, replacements);
        const twice = patchHtml(once, replacements);
        return once === twice;
      }),
    );
  });
});
