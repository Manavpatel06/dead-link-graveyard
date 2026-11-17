import dns from 'dns';

export type SafetyResult = { safe: true } | { safe: false; reason: string };

type DnsLookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<dns.LookupAddress[]>;

/**
 * Convert a dotted-decimal IPv4 string to an unsigned 32-bit integer.
 * Returns NaN if the string is not valid dotted-decimal.
 */
function ipv4ToUint32(ip: string): number {
  const parts = ip.split('.');
  if (parts.length !== 4) return NaN;
  let n = 0;
  for (const part of parts) {
    const byte = parseInt(part, 10);
    if (isNaN(byte) || byte < 0 || byte > 255) return NaN;
    n = (n << 8) | byte;
  }
  // Convert signed 32-bit to unsigned
  return n >>> 0;
}

/**
 * Returns true if the IPv4 address (as uint32) falls inside the given CIDR.
 * cidrBase is the network address as uint32; prefixLen is the prefix length.
 */
function inRange4(ip: number, cidrBase: number, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ip & mask) === (cidrBase & mask);
}

/** Blocked IPv4 CIDRs: [base as uint32, prefix length] */
const BLOCKED_IPV4: Array<[number, number]> = [
  [ipv4ToUint32('10.0.0.0'), 8],       // RFC 1918
  [ipv4ToUint32('172.16.0.0'), 12],    // RFC 1918
  [ipv4ToUint32('192.168.0.0'), 16],   // RFC 1918
  [ipv4ToUint32('127.0.0.0'), 8],      // loopback
  [ipv4ToUint32('169.254.0.0'), 16],   // link-local / metadata
  [ipv4ToUint32('0.0.0.0'), 8],        // this-network
];

/** Specific metadata IPs that are always blocked */
const BLOCKED_IPV4_EXACT: ReadonlySet<number> = new Set([
  ipv4ToUint32('169.254.169.254'), // AWS/GCP/Azure metadata
]);

function isBlockedIPv4(ip: string): boolean {
  const n = ipv4ToUint32(ip);
  if (isNaN(n)) return false;
  if (BLOCKED_IPV4_EXACT.has(n)) return true;
  return BLOCKED_IPV4.some(([base, prefix]) => inRange4(n, base, prefix));
}

/**
 * Expand an IPv6 address string to its full 128-bit bigint representation.
 * Handles :: compression and IPv4-mapped addresses.
 */
function ipv6ToBigInt(ip: string): bigint | null {
  // Handle IPv4-mapped: ::ffff:a.b.c.d
  const ipv4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (ipv4Mapped) {
    const v4 = ipv4ToUint32(ipv4Mapped[1]);
    if (isNaN(v4)) return null;
    return BigInt('0xffff') << 32n | BigInt(v4);
  }

  // Split on ::
  const halves = ip.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;

  const groups = [
    ...left,
    ...Array<string>(missing).fill('0'),
    ...right,
  ];

  if (groups.length !== 8) return null;

  let result = 0n;
  for (const g of groups) {
    const val = parseInt(g || '0', 16);
    if (isNaN(val) || val < 0 || val > 0xffff) return null;
    result = (result << 16n) | BigInt(val);
  }
  return result;
}

/** Returns true if the bigint IP falls inside the given IPv6 CIDR. */
function inRange6(ip: bigint, cidrBase: bigint, prefixLen: number): boolean {
  if (prefixLen === 0) return true;
  const shift = BigInt(128 - prefixLen);
  return ip >> shift === cidrBase >> shift;
}

/** Blocked IPv6 CIDRs: [base as bigint, prefix length] */
const BLOCKED_IPV6: Array<[bigint, number]> = [
  [BigInt('0x00000000000000000000000000000001'), 128], // ::1 loopback
  [BigInt('0xfc000000000000000000000000000000'), 7],   // fc00::/7 unique local
  [BigInt('0xfe800000000000000000000000000000'), 10],  // fe80::/10 link-local
];

function isBlockedIPv6(ip: string): boolean {
  const n = ipv6ToBigInt(ip);
  if (n === null) return false;
  return BLOCKED_IPV6.some(([base, prefix]) => inRange6(n, base, prefix));
}

/**
 * Returns { safe: true } if the URL is safe to fetch, or { safe: false, reason }
 * if it should be blocked.
 *
 * @param rawUrl   The URL to check.
 * @param dnsLookup Injectable DNS lookup function (defaults to dns.promises.lookup).
 */
export async function isSafeUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = (h, o) => dns.promises.lookup(h, o),
): Promise<SafetyResult> {
  // 1. Parse URL
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: 'malformed URL' };
  }

  // 2. Reject non-http(s) schemes
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, reason: `blocked scheme: ${parsed.protocol}` };
  }

  const hostname = parsed.hostname;

  // 3. Resolve hostname
  let addresses: dns.LookupAddress[];
  try {
    addresses = await dnsLookup(hostname, { all: true });
  } catch {
    // DNS failure – we don't block here (classifier will mark it dead)
    return { safe: true };
  }

  // 4. Check each resolved address
  for (const { address, family } of addresses) {
    if (family === 4) {
      if (isBlockedIPv4(address)) {
        return { safe: false, reason: `private/reserved IPv4 address: ${address}` };
      }
    } else if (family === 6) {
      if (isBlockedIPv6(address)) {
        return { safe: false, reason: `private/reserved IPv6 address: ${address}` };
      }
    }
  }

  return { safe: true };
}
