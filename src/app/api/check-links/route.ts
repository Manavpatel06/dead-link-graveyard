import type { NextRequest } from 'next/server';
import type { InputFormat, LinkResult } from '@/lib/types';
import { extractLinks } from '@/lib/extract/links';
import { classifyLink } from '@/lib/check/classify';
import { selectSnapshot } from '@/lib/archive/select';
import { loadPage } from '@/lib/check/pageLoader';
import { runPool } from '@/lib/check/pool';
import { summarise } from '@/lib/check/summarise';
import { isSafeUrl } from '@/lib/check/ssrf';

const LINK_CONCURRENCY = 10;
const ARCHIVE_CONCURRENCY = 2; // per archive-api steering rule
const LINK_TIMEOUT_MS = 10_000;
const LINK_MAX_REDIRECTS = 5;

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(req: NextRequest): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as Record<string, unknown>).type !== 'string' ||
    typeof (body as Record<string, unknown>).input !== 'string'
  ) {
    return new Response('"type" and "input" are required', { status: 400 });
  }

  const { type, input } = body as { type: string; input: string };
  if (!input.trim()) {
    return new Response('Input must not be empty', { status: 400 });
  }

  const knownFormats: InputFormat[] = ['url', 'text', 'markdown', 'html'];
  if (!knownFormats.includes(type as InputFormat)) {
    return new Response(`Unknown type "${type}"`, { status: 400 });
  }
  const format = type as InputFormat;

  // For page-URL inputs: fetch the page, then extract from its HTML.
  let extractSource = input;
  let extractFormat: InputFormat = format;

  if (format === 'url') {
    const safety = await isSafeUrl(input);
    if (!safety.safe) {
      return new Response(`SSRF: ${safety.reason}`, { status: 400 });
    }
    const page = await loadPage(input);
    if (!page.ok) {
      return new Response(`Could not fetch URL: ${page.reason}`, { status: 400 });
    }
    extractSource = page.body;
    extractFormat = 'html';
  }

  const { links, capped } = extractLinks(extractSource, extractFormat);
  if (links.length === 0) {
    return new Response('No links found in input', { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const enqueue = (event: string, data: unknown): void => {
        controller.enqueue(encoder.encode(sseFrame(event, data)));
      };

      enqueue('start', { total: links.length, capped });

      // Phase 1: classify all links with bounded concurrency.
      const classifyTasks = links.map((link) => async () => {
        const classified = await classifyLink(link.url, {
          timeoutMs: LINK_TIMEOUT_MS,
          maxRedirects: LINK_MAX_REDIRECTS,
        });

        // Skipped links (SSRF-rejected) are emitted immediately with no archive lookup.
        if (classified.status === 'skipped') {
          const result: LinkResult = {
            type: 'skipped',
            url: link.url,
            text: link.text,
            reason: classified.reason,
          };
          enqueue('result', { data: result });
          return { link, classified, preliminary: result };
        }

        // Emit a preliminary result (snapshot TBD for dead/timeout).
        let preliminary: LinkResult;
        if (classified.status === 'alive') {
          preliminary = { type: 'alive', url: link.url, text: link.text };
        } else if (classified.status === 'redirected') {
          preliminary = {
            type: 'redirected',
            url: link.url,
            text: link.text,
            finalUrl: classified.finalUrl,
          };
        } else if (classified.status === 'dead') {
          preliminary = {
            type: 'dead',
            url: link.url,
            text: link.text,
            cause: classified.cause,
            snapshot: { found: false },
          };
        } else {
          preliminary = {
            type: 'timeout',
            url: link.url,
            text: link.text,
            snapshot: { found: false },
          };
        }

        enqueue('result', { data: preliminary });
        return { link, classified, preliminary };
      });

      type ClassifyOutput = {
        link: (typeof links)[0];
        classified: Awaited<ReturnType<typeof classifyLink>>;
        preliminary: LinkResult;
      };
      const classifyResults: ClassifyOutput[] = [];
      await runPool(classifyTasks, LINK_CONCURRENCY, (r) => {
        classifyResults.push(r);
      });

      // Phase 2: archive lookups for dead/timeout links, bounded concurrency of 2.
      const needsArchive = classifyResults.filter(
        (r) =>
          r.classified.status === 'dead' || r.classified.status === 'timeout',
      );

      const archiveTasks = needsArchive.map(({ link, classified, preliminary }) => async () => {
        const { selection, firstSeen, lastSeenAlive } = await selectSnapshot(link.url);

        let updated: LinkResult;
        if (classified.status === 'dead') {
          updated = {
            ...(preliminary as Extract<LinkResult, { type: 'dead' }>),
            snapshot: selection,
            ...(firstSeen ? { firstSeen } : {}),
            ...(lastSeenAlive ? { lastSeenAlive } : {}),
          };
        } else {
          updated = {
            ...(preliminary as Extract<LinkResult, { type: 'timeout' }>),
            snapshot: selection,
          };
        }
        enqueue('result', { data: updated });
        return updated;
      });

      const finalResults: LinkResult[] = classifyResults
        .filter(
          (r) =>
            r.classified.status !== 'dead' && r.classified.status !== 'timeout',
        )
        .map((r) => r.preliminary);

      await runPool(archiveTasks, ARCHIVE_CONCURRENCY, (r) => {
        finalResults.push(r);
      });

      enqueue('done', { summary: summarise(finalResults) });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
