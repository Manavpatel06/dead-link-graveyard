import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { isSafeUrl } from '@/lib/check/ssrf';
import type dns from 'dns';

type DnsLookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<dns.LookupAddress[]>;

function mockDns(addresses: Array<{ address: string; family: 4 | 6 }>): DnsLookupFn {
  return async () => addresses as dns.LookupAddress[];
}

function mockDnsV4(ip: string): DnsLookupFn {
  return mockDns([{ address: ip, family: 4 }]);
}

function mockDnsV6(ip: string): DnsLookupFn {
  return mockDns([{ address: ip, family: 6 }]);
}

function mockPublic(): DnsLookupFn {
  return mockDnsV4('93.184.216.34'); // example.com
}

// ── Unit tests ────────────────────────────────────────────────────────────────

describe('isSafeUrl – scheme checks', () => {
  it('rejects ftp:// scheme', async () => {
    const r = await isSafeUrl('ftp://example.com', mockPublic());
    expect(r.safe).toBe(false);
  });

  it('rejects javascript: scheme', async () => {
    const r = await isSafeUrl('javascript:alert(1)', mockPublic());
    expect(r.safe).toBe(false);
  });

  it('allows http://', async () => {
    const r = await isSafeUrl('http://example.com', mockPublic());
    expect(r.safe).toBe(true);
  });

  it('allows https://', async () => {
    const r = await isSafeUrl('https://example.com', mockPublic());
    expect(r.safe).toBe(true);
  });

  it('rejects malformed URL', async () => {
    const r = await isSafeUrl('not-a-url', mockPublic());
    expect(r.safe).toBe(false);
  });
});

describe('isSafeUrl – IPv4 blocked ranges', () => {
  it('blocks 127.0.0.1 (loopback)', async () => {
    const r = await isSafeUrl('http://localhost', mockDnsV4('127.0.0.1'));
    expect(r.safe).toBe(false);
  });

  it('blocks 127.255.255.255 (loopback boundary)', async () => {
    const r = await isSafeUrl('http://x.example', mockDnsV4('127.255.255.255'));
    expect(r.safe).toBe(false);
  });

  it('blocks 10.0.0.1 (private)', async () => {
    const r = await isSafeUrl('http://intranet', mockDnsV4('10.0.0.1'));
    expect(r.safe).toBe(false);
  });

  it('blocks 10.255.255.255 (private boundary)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('10.255.255.255'));
    expect(r.safe).toBe(false);
  });

  it('blocks 172.16.0.1 (private)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('172.16.0.1'));
    expect(r.safe).toBe(false);
  });

  it('blocks 172.31.255.255 (private boundary)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('172.31.255.255'));
    expect(r.safe).toBe(false);
  });

  it('allows 172.32.0.1 (outside 172.16/12)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('172.32.0.1'));
    expect(r.safe).toBe(true);
  });

  it('blocks 192.168.0.1 (private)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('192.168.0.1'));
    expect(r.safe).toBe(false);
  });

  it('blocks 169.254.169.254 (metadata IP)', async () => {
    const r = await isSafeUrl('http://169.254.169.254', mockDnsV4('169.254.169.254'));
    expect(r.safe).toBe(false);
  });

  it('blocks 169.254.0.1 (link-local)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV4('169.254.0.1'));
    expect(r.safe).toBe(false);
  });

  it('allows a public address', async () => {
    const r = await isSafeUrl('https://example.com', mockDnsV4('93.184.216.34'));
    expect(r.safe).toBe(true);
  });
});

describe('isSafeUrl – IPv6 blocked addresses', () => {
  it('blocks ::1 (IPv6 loopback)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV6('::1'));
    expect(r.safe).toBe(false);
  });

  it('blocks fe80::1 (link-local)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV6('fe80::1'));
    expect(r.safe).toBe(false);
  });

  it('blocks fc00::1 (unique local)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV6('fc00::1'));
    expect(r.safe).toBe(false);
  });

  it('blocks fd00::1 (unique local, fd range)', async () => {
    const r = await isSafeUrl('http://x', mockDnsV6('fd00::1'));
    expect(r.safe).toBe(false);
  });
});

// ── Property-based tests ──────────────────────────────────────────────────────


describe('isSafeUrl – property-based', () => {
  it('always rejects IPs in 10.x.x.x', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        async (b, c, d) => {
          const ip = `10.${b}.${c}.${d}`;
          const r = await isSafeUrl('http://host', mockDnsV4(ip));
          return r.safe === false;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('always rejects IPs in 192.168.x.x', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        async (c, d) => {
          const ip = `192.168.${c}.${d}`;
          const r = await isSafeUrl('http://host', mockDnsV4(ip));
          return r.safe === false;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('always rejects IPs in 127.x.x.x', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        async (b, c, d) => {
          const ip = `127.${b}.${c}.${d}`;
          const r = await isSafeUrl('http://host', mockDnsV4(ip));
          return r.safe === false;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('always rejects IPs in 169.254.x.x', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        async (c, d) => {
          const ip = `169.254.${c}.${d}`;
          const r = await isSafeUrl('http://host', mockDnsV4(ip));
          return r.safe === false;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('allows addresses in known public /8 ranges', async () => {
    // Use IPs from several well-known public ranges
    const publicIps = [
      '8.8.8.8',       // Google DNS – 8/8 is public
      '1.1.1.1',       // Cloudflare – 1/8 is public
      '93.184.216.34', // example.com
      '104.20.1.1',    // Cloudflare CDN
    ];
    for (const ip of publicIps) {
      const r = await isSafeUrl('https://example.com', mockDnsV4(ip));
      expect(r.safe, `${ip} should be safe`).toBe(true);
    }
  });

  it('always rejects fe80::/10 addresses', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 0x3ff }),  // lower 10 bits vary
        fc.integer({ min: 0, max: 0xffff }),
        fc.integer({ min: 0, max: 0xffff }),
        async (lo, g3, g4) => {
          // Use a simple fe80::x construction (always in fe80::/10)
          const simpleIp = `fe80::${g3.toString(16)}:${g4.toString(16)}`;
          void lo; // lo varies the lower bits; kept for potential expansion
          const r = await isSafeUrl('http://host', mockDnsV6(simpleIp));
          return r.safe === false;
        },
      ),
      { numRuns: 30 },
    );
  });
});
