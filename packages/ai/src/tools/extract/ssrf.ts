import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ToolError } from '../errors.js';

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal']);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_PORTS = new Set(['', '80', '443']);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
  const a = parts[0]!;
  const b = parts[1]!;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) || // link-local incl. cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    a >= 224 // multicast/reserved
  );
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
  // IPv4-mapped IPv6 (::ffff:a.b.c.d)
  const mapped = lower.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) return isPrivateIPv4(mapped[1]);
  return false;
}

function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isPrivateIPv4(ip);
  if (family === 6) return isPrivateIPv6(ip);
  return true; // not an IP literal → treat as blocked
}

/**
 * SSRF guard for any code path that fetches a user-influenced URL directly.
 * Remote fetch providers (TinyFetch) enforce this server-side too; this is
 * defense-in-depth for local/direct fetches and redirect targets.
 *
 * Checks: http/https only, standard ports, no private/loopback/link-local
 * IPs — including DNS resolution results (rebinding surface is reduced by
 * resolving at check time; callers should still re-validate redirect targets).
 */
export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ToolError('URL_BLOCKED', `Invalid URL: ${rawUrl}`);
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new ToolError('URL_BLOCKED', `Blocked protocol: ${url.protocol}`);
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new ToolError('URL_BLOCKED', `Blocked port: ${url.port}`);
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new ToolError('URL_BLOCKED', `Blocked hostname: ${host}`);
  }

  // IP literal?
  if (isIP(host.replace(/^\[|\]$/g, ''))) {
    if (isBlockedIp(host.replace(/^\[|\]$/g, ''))) {
      throw new ToolError('URL_BLOCKED', `Blocked private/reserved IP: ${host}`);
    }
    return url;
  }

  // Resolve DNS and check all answers.
  try {
    const addresses = await lookup(host, { all: true });
    if (addresses.length === 0) throw new ToolError('URL_BLOCKED', `DNS resolution failed for ${host}`);
    for (const { address } of addresses) {
      if (isBlockedIp(address)) {
        throw new ToolError('URL_BLOCKED', `${host} resolves to blocked address ${address}`);
      }
    }
  } catch (err) {
    if (err instanceof ToolError) throw err;
    throw new ToolError('URL_BLOCKED', `DNS resolution failed for ${host}`, { cause: err });
  }

  return url;
}
