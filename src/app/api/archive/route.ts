import type { NextRequest } from 'next/server';
import { selectSnapshot } from '@/lib/archive/select';
import { isSafeUrl } from '@/lib/check/ssrf';

export async function POST(req: NextRequest): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  if (typeof body !== 'object' || body === null) {
    return new Response('Request body must be an object', { status: 400 });
  }

  const { url, pageDate } = body as Record<string, unknown>;

  if (typeof url !== 'string' || !url.trim()) {
    return new Response('"url" is required', { status: 400 });
  }

  const safety = await isSafeUrl(url);
  if (!safety.safe) {
    return new Response(`SSRF: ${safety.reason}`, { status: 400 });
  }

  let parsedDate: Date | undefined;
  if (pageDate !== undefined) {
    if (typeof pageDate !== 'string') {
      return new Response('"pageDate" must be an ISO date string', { status: 400 });
    }
    parsedDate = new Date(pageDate);
    if (isNaN(parsedDate.getTime())) {
      return new Response('"pageDate" is not a valid date', { status: 400 });
    }
  }

  const { selection } = await selectSnapshot(url, parsedDate);
  return Response.json(selection);
}
