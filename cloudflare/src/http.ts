import type { Env } from './types';

/** Hash court déterministe (SHA-1 tronqué) pour les ETag. */
export async function sha1Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

export interface CorsOptions {
  /** true = jamais de wildcard (ingest, admin). */
  strict?: boolean;
}

export function corsHeaders(request: Request, env: Env, opts: CorsOptions = {}): Record<string, string> {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(origin)) {
    return {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      vary: 'Origin',
    };
  }
  if (!opts.strict && list.includes('*')) {
    return { 'access-control-allow-origin': '*', vary: 'Origin' };
  }
  return { vary: 'Origin' };
}

export const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'x-frame-options': 'DENY',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

export interface JsonOptions {
  status?: number;
  cacheControl?: string;
  cors?: CorsOptions;
  extraHeaders?: Record<string, string>;
}

/** Réponse JSON avec ETag + 304 et en-têtes de sécurité/CORS. */
export async function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  opts: JsonOptions = {},
): Promise<Response> {
  const body = JSON.stringify(data);
  const etag = `"${await sha1Hex(body)}"`;
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': opts.cacheControl ?? 'public, max-age=120, stale-while-revalidate=300',
    etag,
    ...SECURITY_HEADERS,
    ...corsHeaders(request, env, opts.cors),
    ...(opts.extraHeaders ?? {}),
  };

  const inm = request.headers.get('if-none-match');
  if (inm && inm.split(',').map((s) => s.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { status: opts.status ?? 200, headers });
}

export async function textResponse(
  request: Request,
  env: Env,
  body: string,
  contentType: string,
  opts: JsonOptions = {},
): Promise<Response> {
  const etag = `"${await sha1Hex(body)}"`;
  const headers: Record<string, string> = {
    'content-type': contentType,
    'cache-control': opts.cacheControl ?? 'public, max-age=300',
    etag,
    ...SECURITY_HEADERS,
    ...corsHeaders(request, env, opts.cors),
  };
  const inm = request.headers.get('if-none-match');
  if (inm && inm.split(',').map((s) => s.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { status: opts.status ?? 200, headers });
}

export function errorResponse(request: Request, env: Env, status: number, code: string, message: string): Response {
  const body = JSON.stringify({ error: code, message });
  return new Response(body, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
      ...corsHeaders(request, env, { strict: true }),
    },
  });
}

export function parseLimit(raw: string | null, def = 50, max = 200): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(max, Math.floor(n));
}

export function parseOffset(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function boolParam(raw: string | null): boolean | undefined {
  if (raw == null) return undefined;
  if (['1', 'true', 'yes', 'oui'].includes(raw.toLowerCase())) return true;
  if (['0', 'false', 'no', 'non'].includes(raw.toLowerCase())) return false;
  return undefined;
}

/** Nettoie une requête FTS5 : tokens alphanumériques, préfixe `*`, opérateur AND. */
export function ftsQuery(raw: string): string | null {
  const tokens = (raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}
