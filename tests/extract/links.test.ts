import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { extractLinks } from '@/lib/extract/links';

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('extractLinks – plain text', () => {
  it('extracts a single bare URL', () => {
    const r = extractLinks('Visit https://example.com today', 'text');
    expect(r.links).toHaveLength(1);
    expect(r.links[0].url).toBe('https://example.com');
    expect(r.capped).toBe(false);
    expect(r.format).toBe('text');
  });

  it('extracts multiple bare URLs', () => {
    const r = extractLinks(
      'See https://a.com and https://b.com for details',
      'text',
    );
    expect(r.links.map((l) => l.url)).toEqual([
      'https://a.com',
      'https://b.com',
    ]);
  });

  it('returns empty array for no URLs', () => {
    const r = extractLinks('no links here', 'text');
    expect(r.links).toHaveLength(0);
    expect(r.capped).toBe(false);
  });

  it('filters out non-http(s) schemes', () => {
    const r = extractLinks('ftp://files.example.com and https://ok.example.com', 'text');
    expect(r.links).toHaveLength(1);
    expect(r.links[0].url).toContain('ok.example.com');
  });

  it('trims trailing punctuation from bare URLs', () => {
    const r = extractLinks('Go to https://example.com.', 'text');
    expect(r.links[0].url).toBe('https://example.com');
  });
});

describe('extractLinks – Markdown', () => {
  it('extracts [text](url) links', () => {
    const r = extractLinks('[Example](https://example.com)', 'markdown');
    expect(r.links).toHaveLength(1);
    expect(r.links[0].url).toBe('https://example.com');
    expect(r.links[0].text).toBe('Example');
  });

  it('extracts <url> autolinks', () => {
    const r = extractLinks('<https://autolink.example.com>', 'markdown');
    expect(r.links).toHaveLength(1);
    expect(r.links[0].url).toBe('https://autolink.example.com');
  });

  it('extracts bare URLs in Markdown', () => {
    const r = extractLinks('Check https://bare.example.com out', 'markdown');
    expect(r.links.some((l) => l.url.includes('bare.example.com'))).toBe(true);
  });

  it('de-duplicates the same URL appearing in [text](url) and bare form', () => {
    const r = extractLinks(
      '[Link](https://example.com) also https://example.com',
      'markdown',
    );
    expect(r.links).toHaveLength(1);
    expect(r.links[0].occurrences).toBeGreaterThanOrEqual(1);
  });
});

describe('extractLinks – HTML', () => {
  it('extracts href attributes', () => {
    const r = extractLinks('<a href="https://html.example.com">link</a>', 'html');
    expect(r.links.some((l) => l.url.includes('html.example.com'))).toBe(true);
  });

  it('extracts src attributes', () => {
    const r = extractLinks('<img src="https://img.example.com/pic.png">', 'html');
    expect(r.links.some((l) => l.url.includes('img.example.com'))).toBe(true);
  });

  it('filters non-http(s) href values', () => {
    const r = extractLinks('<a href="mailto:foo@bar.com">mail</a>', 'html');
    expect(r.links).toHaveLength(0);
  });
});

describe('extractLinks – deduplication', () => {
  it('collapses duplicate URLs across a document', () => {
    const r = extractLinks(
      'https://dup.example.com https://dup.example.com https://dup.example.com',
      'text',
    );
    expect(r.links).toHaveLength(1);
    expect(r.links[0].occurrences).toBe(3);
  });

  it('normalises URL case for deduplication', () => {
    const r = extractLinks(
      'https://EXAMPLE.COM https://example.com',
      'text',
    );
    expect(r.links).toHaveLength(1);
  });
});

describe('extractLinks – cap', () => {
  it('caps output at 200 and sets capped:true', () => {
    const urls = Array.from(
      { length: 250 },
      (_, i) => `https://url${i}.example.com`,
    ).join(' ');
    const r = extractLinks(urls, 'text');
    expect(r.links).toHaveLength(200);
    expect(r.capped).toBe(true);
  });

  it('capped:false when exactly 200 unique URLs', () => {
    const urls = Array.from(
      { length: 200 },
      (_, i) => `https://url${i}.example.com`,
    ).join(' ');
    const r = extractLinks(urls, 'text');
    expect(r.links).toHaveLength(200);
    expect(r.capped).toBe(false);
  });
});

// ── Property-based tests ──────────────────────────────────────────────────────

describe('extractLinks – property-based', () => {
  it('cap invariant: never returns more than 200 links', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.webUrl({ withFragments: false }),
          { minLength: 0, maxLength: 500 },
        ),
        (urls) => {
          const source = urls.join(' ');
          const r = extractLinks(source, 'text');
          return r.links.length <= 200;
        },
      ),
    );
  });

  it('deduplication: unique count <= total occurrences sum', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.webUrl({ withFragments: false }),
          { minLength: 0, maxLength: 100 },
        ),
        (urls) => {
          // repeat each URL twice so there are definitely duplicates
          const source = [...urls, ...urls].join(' ');
          const r = extractLinks(source, 'text');
          const totalOccurrences = r.links.reduce(
            (sum, l) => sum + l.occurrences,
            0,
          );
          return r.links.length <= totalOccurrences;
        },
      ),
    );
  });
});
