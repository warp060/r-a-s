import type { Request } from 'express';
import os from 'node:os';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function isPrivateLanIpv4(address: string): boolean {
  if (address.startsWith('192.168.') || address.startsWith('10.')) {
    return true;
  }
  if (address.startsWith('172.')) {
    const second = Number.parseInt(address.split('.')[1] ?? '', 10);
    return second >= 16 && second <= 31;
  }
  return false;
}

/**
 * Returns the machine's preferred non-loopback IPv4 LAN address so phone QR scans
 * resolve to this server on the local Wi-Fi/network instead of phone-local `localhost`.
 */
export function getLocalLanIpv4(): string | null {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ name: string; address: string; score: number }> = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('virtual') ||
      lowerName.includes('vmware') ||
      lowerName.includes('vbox') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('docker');

    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      let score = 0;
      if (!isVirtual) score += 100;
      if (isPrivateLanIpv4(entry.address)) score += 50;
      if (lowerName.includes('wi-fi') || lowerName.includes('wlan') || lowerName.includes('ethernet')) {
        score += 20;
      }
      candidates.push({ name, address: entry.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address ?? null;
}

function isLoopbackHostHeader(hostHeader: string): boolean {
  const hostOnly = hostHeader.replace(/:\d+$/, '').toLowerCase();
  return LOOPBACK_HOSTS.has(hostOnly);
}

/**
 * Resolves the external base URL used inside table QR codes.
 * Uses PUBLIC_URL / non-localhost APP_URL when configured, or replaces `localhost`
 * with the host's LAN IPv4 address so mobile camera scanners can connect.
 */
export function resolvePublicBaseUrl(req: Request): string {
  const explicitPublic = process.env['PUBLIC_URL']?.trim();
  if (explicitPublic && /^https?:\/\//i.test(explicitPublic)) {
    return explicitPublic.replace(/\/+$/, '');
  }

  const appUrl = process.env['APP_URL']?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      const parsed = new URL(appUrl);
      if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
        return appUrl.replace(/\/+$/, '');
      }
    } catch {
      // Fall back to request host
    }
  }

  const hostHeader = req.get('host') ?? `localhost:${process.env['PORT'] ?? 3000}`;
  if (isLoopbackHostHeader(hostHeader)) {
    const lanIp = getLocalLanIpv4();
    if (lanIp) {
      const portMatch = hostHeader.match(/:(\d+)$/);
      const portSuffix = portMatch ? `:${portMatch[1]}` : '';
      return `${req.protocol}://${lanIp}${portSuffix}`;
    }
  }

  return `${req.protocol}://${hostHeader}`;
}
