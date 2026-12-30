import type { SourceRun } from '../../packages/core/src/schema';
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from '../../packages/core/src/security';

export interface Ctx {
  now: string;
  runs: SourceRun[];
}

export function createCtx(now: string = new Date().toISOString()): Ctx {
  return { now, runs: [] };
}

export class HttpError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export async function getText(url: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const res = await safeFetch(url, opts);
  if (!res.ok) {
    throw new HttpError(res.error ?? `HTTP ${res.status}`, res.status || null);
  }
  return res;
}

export async function getJson<T = unknown>(url: string, opts: SafeFetchOptions = {}): Promise<T> {
  const res = await getText(url, { ...opts, headers: { accept: 'application/json', ...(opts.headers ?? {}) } });
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new HttpError(`JSON invalide depuis ${url}`, res.status);
  }
}

export interface SourceMeta {
  id: string;
  source: string;
  tier: 1 | 2 | 3;
  url: string;
}

/**
 * Exécute une collecte et enregistre systématiquement une ligne de santé
 * (succès ou échec) sans jamais faire échouer l'ensemble du pipeline.
 */
export async function withSource<T>(
  ctx: Ctx,
  meta: SourceMeta,
  fn: () => Promise<{ items: number; value: T }>,
): Promise<T | null> {
  const started = Date.now();
  try {
    const { items, value } = await fn();
    ctx.runs.push({
      id: meta.id,
      source: meta.source,
      tier: meta.tier,
      ok: true,
      http_status: 200,
      ms: Math.max(0, Date.now() - started),
      items,
      error: null,
      ran_at: ctx.now,
    });
    return value;
  } catch (err) {
    const status = err instanceof HttpError ? err.status : null;
    const message = err instanceof Error ? err.message : String(err);
    ctx.runs.push({
      id: meta.id,
      source: meta.source,
      tier: meta.tier,
      ok: false,
      http_status: status,
      ms: Math.max(0, Date.now() - started),
      items: 0,
      error: message.slice(0, 240),
      ran_at: ctx.now,
    });
    return null;
  }
}
