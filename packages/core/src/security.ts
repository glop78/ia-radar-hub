/**
 * Garde-fous réseau et hygiène de rendu.
 * Compatible Node 22 et Cloudflare Workers (Web Fetch API uniquement).
 */

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'instance-data',
  'kubernetes.default',
  'kubernetes.default.svc',
]);

export interface ParsedIp {
  kind: 4 | 6;
  bytes: number[];
}

/** Analyse une IPv4 pointée en 4 octets, ou null. */
export function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    out.push(n);
  }
  return out;
}

/** Analyse une IPv6 (forme complète, compressée, ou IPv4-mappée) en octets, ou null. */
export function parseIpv6(rawHost: string): number[] | null {
  let host = rawHost.replace(/^\[|\]$/g, '').split('%')[0]!.toLowerCase();
  if (!host.includes(':')) return null;

  // Queue IPv4 (ex. ::ffff:127.0.0.1) -> deux groupes hexadécimaux
  const v4tail = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(host);
  if (v4tail) {
    const v4 = parseIpv4(v4tail[1]!);
    if (!v4) return null;
    const hi = ((v4[0]! << 8) | v4[1]!).toString(16);
    const lo = ((v4[2]! << 8) | v4[3]!).toString(16);
    host = `${host.slice(0, host.length - v4tail[1]!.length)}${hi}:${lo}`;
  }

  const halves = host.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':').filter((s) => s !== '') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':').filter((s) => s !== '') : [];
  const missing = 8 - (head.length + tail.length);
  if (halves.length === 1 && head.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...tail];
  if (groups.length !== 8) return null;

  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push((n >> 8) & 0xff, n & 0xff);
  }
  return bytes;
}

export function parseIp(host: string): ParsedIp | null {
  const v4 = parseIpv4(host);
  if (v4) return { kind: 4, bytes: v4 };
  const v6 = parseIpv6(host);
  if (v6) return { kind: 6, bytes: v6 };
  return null;
}

function isBlockedIpv4(b: number[]): boolean {
  const [a, c] = [b[0]!, b[1]!];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10/8
  if (a === 127) return true; // loopback
  if (a === 169 && c === 254) return true; // link-local / métadonnées cloud
  if (a === 172 && c >= 16 && c <= 31) return true; // 172.16/12
  if (a === 192 && c === 168) return true; // 192.168/16
  if (a === 100 && c >= 64 && c <= 127) return true; // CGNAT 100.64/10
  if (a === 192 && c === 0 && b[2] === 0) return true; // 192.0.0/24
  if (a === 198 && (c === 18 || c === 19)) return true; // 198.18/15
  if (a >= 224) return true; // multicast + réservé
  return false;
}

function isBlockedIpv6(b: number[]): boolean {
  const allZero = b.every((x) => x === 0);
  if (allZero) return true; // ::
  if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return true; // ::1
  // IPv4-mappée ::ffff:0:0/96
  if (b.slice(0, 10).every((x) => x === 0) && b[10] === 0xff && b[11] === 0xff) {
    return isBlockedIpv4(b.slice(12));
  }
  if ((b[0]! & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0xff) return true; // multicast
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true; // doc
  return false;
}

/** Vrai si l'hôte (nom ou IP littérale) est interdit par la politique anti-SSRF. */
export function isBlockedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host.endsWith('.home.arpa')) return true;
  const ip = parseIp(host);
  if (ip) return ip.kind === 4 ? isBlockedIpv4(ip.bytes) : isBlockedIpv6(ip.bytes);
  if (!host.includes('.')) return true; // nom non qualifié (intranet)
  return false;
}

/** Valide une URL sortante : http/https uniquement, hôte non bloqué. */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`URL invalide: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Protocole interdit: ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error('Identifiants dans l’URL interdits');
  }
  if (isBlockedHost(url.hostname)) {
    throw new Error(`Hôte bloqué (anti-SSRF): ${url.hostname}`);
  }
  return url;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
  maxRedirects?: number;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  url: string;
  body: string;
  bytes: number;
  ms: number;
  error: string | null;
}

const DEFAULT_UA = 'AIRadarHub/0.1 (+https://github.com/ai-radar-hub; veille gratuite)';

async function readCapped(res: Response, maxBytes: number): Promise<{ text: string; bytes: number }> {
  if (!res.body) {
    const text = await res.text();
    const buf = new TextEncoder().encode(text);
    return { text: buf.byteLength > maxBytes ? text.slice(0, maxBytes) : text, bytes: Math.min(buf.byteLength, maxBytes) };
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      const remain = maxBytes - total;
      if (remain > 0) chunks.push(value.subarray(0, remain));
      total = maxBytes;
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    merged.set(c, off);
    off += c.byteLength;
  }
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(merged), bytes: total };
}

/** Fetch durci : anti-SSRF à chaque redirection, timeout, plafond de taille. */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const maxBytes = opts.maxBytes ?? 8 * 1024 * 1024;
  const maxRedirects = opts.maxRedirects ?? 3;
  let current = rawUrl;

  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const url = assertSafeUrl(current);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url.toString(), {
          method: opts.method ?? 'GET',
          headers: {
            'user-agent': DEFAULT_UA,
            accept: '*/*',
            ...(opts.headers ?? {}),
          },
          body: opts.body,
          redirect: 'manual',
          signal: controller.signal,
        });

        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get('location');
          if (!loc) {
            return { ok: false, status: res.status, url: url.toString(), body: '', bytes: 0, ms: Date.now() - started, error: 'Redirection sans Location' };
          }
          const next = new URL(loc, url).toString();
          assertSafeUrl(next); // lève si la cible est interne
          current = next;
          continue;
        }

        const { text, bytes } = await readCapped(res, maxBytes);
        return {
          ok: res.ok,
          status: res.status,
          url: url.toString(),
          body: text,
          bytes,
          ms: Date.now() - started,
          error: res.ok ? null : `HTTP ${res.status}`,
        };
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, status: 0, url: current, body: '', bytes: 0, ms: Date.now() - started, error: 'Trop de redirections' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, url: current, body: '', bytes: 0, ms: Date.now() - started, error: message };
  }
}

/** Comparaison en temps constant (longueurs masquées) — compatible Web + Node. */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length, 1);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

/** Échappe un texte pour insertion HTML (défense en profondeur, jamais utilisé avec innerHTML). */
export function escapeHtml(input: string): string {
  return (input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Retourne l'URL si elle est http/https, sinon null (garde-fou de rendu des liens). */
export function safeLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  if (!/^https?:\/\//i.test(v)) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}
