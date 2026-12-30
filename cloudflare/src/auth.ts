import { constantTimeEqual } from '../../packages/core/src/security';
import type { Env } from './types';

/** Extrait le jeton Bearer d'une requête (Authorization ou en-tête dédié). */
export function extractBearer(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (auth) {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m && m[1]) return m[1]!.trim();
  }
  return null;
}

/**
 * Vérifie le jeton d'ingestion en temps constant.
 * Retourne un code HTTP explicite : 503 si le secret n'est pas configuré, 401 sinon.
 */
export function checkIngestAuth(request: Request, env: Env): { ok: true } | { ok: false; status: 401 | 503; code: string } {
  const expected = env.RADAR_INGEST_TOKEN?.trim();
  if (!expected) return { ok: false, status: 503, code: 'ingest_not_configured' };
  const token = extractBearer(request);
  if (!token) return { ok: false, status: 401, code: 'missing_bearer' };
  if (!constantTimeEqual(token, expected)) return { ok: false, status: 401, code: 'invalid_token' };
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Cloudflare Access — vérification JWT RS256 (JWKS), fail-closed      */
/* ------------------------------------------------------------------ */

interface Jwk {
  kid?: string;
  kty?: string;
  alg?: string;
  n?: string;
  e?: string;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface JwtPayload {
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  iss?: string;
  sub?: string;
  email?: string;
}

let jwksCache: { url: string; keys: Jwk[]; at: number } | null = null;
const JWKS_TTL_MS = 10 * 60_000;

function b64urlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const buffer = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson<T>(part: string): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as T;
  } catch {
    return null;
  }
}

async function fetchJwks(teamDomain: string): Promise<Jwk[] | null> {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (jwksCache && jwksCache.url === url && Date.now() - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' }, cf: { cacheTtl: 300 } } as RequestInit);
    if (!res.ok) return null;
    const doc = (await res.json()) as { keys?: Jwk[] };
    const keys = Array.isArray(doc.keys) ? doc.keys : [];
    if (keys.length === 0) return null;
    jwksCache = { url, keys, at: Date.now() };
    return keys;
  } catch {
    return null;
  }
}

export interface AdminAuthResult {
  ok: boolean;
  status: number;
  code: string;
  email?: string;
}

/**
 * Vérifie un JWT Cloudflare Access : signature RS256 via JWKS, `aud`, `exp`, `iss`.
 * Fail-closed : toute configuration absente ou toute erreur renvoie un refus.
 */
export async function verifyAdminJwt(request: Request, env: Env): Promise<AdminAuthResult> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
  const aud = env.ADMIN_AUD?.trim();
  if (!teamDomain || !aud) return { ok: false, status: 503, code: 'admin_not_configured' };

  const token = request.headers.get('cf-access-jwt-assertion') ?? extractBearer(request);
  if (!token) return { ok: false, status: 401, code: 'missing_jwt' };

  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, status: 401, code: 'malformed_jwt' };
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  const header = decodeJson<JwtHeader>(headerPart);
  const payload = decodeJson<JwtPayload>(payloadPart);
  if (!header || !payload) return { ok: false, status: 401, code: 'malformed_jwt' };
  if (header.alg !== 'RS256') return { ok: false, status: 401, code: 'unsupported_alg' };

  const keys = await fetchJwks(teamDomain);
  if (!keys) return { ok: false, status: 503, code: 'jwks_unavailable' };
  const jwk = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
  if (!jwk || !jwk.n || !jwk.e) return { ok: false, status: 401, code: 'unknown_key' };

  const nowSec = Math.floor(Date.now() / 1000);
  const audiences = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (!audiences.includes(aud)) return { ok: false, status: 401, code: 'bad_audience' };
  if (typeof payload.exp !== 'number' || payload.exp < nowSec - 30) return { ok: false, status: 401, code: 'expired' };
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) return { ok: false, status: 401, code: 'not_yet_valid' };
  if (payload.iss && !payload.iss.endsWith(`.cloudflareaccess.com`)) return { ok: false, status: 401, code: 'bad_issuer' };

  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signature = b64urlToBytes(signaturePart);
    const data = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature as unknown as never, data as unknown as never);
    if (!valid) return { ok: false, status: 401, code: 'bad_signature' };
  } catch {
    return { ok: false, status: 401, code: 'verification_failed' };
  }

  return { ok: true, status: 200, code: 'ok', email: payload.email };
}
