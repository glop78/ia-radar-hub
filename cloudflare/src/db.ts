import type { Env } from './types';
import { ftsQuery } from './http';

/* ------------------------------------------------------------------ */
/* Accès bas niveau                                                    */
/* ------------------------------------------------------------------ */

export async function qAll<T = Record<string, unknown>>(env: Env, sql: string, params: unknown[] = []): Promise<T[]> {
  const stmt = params.length > 0 ? env.DB.prepare(sql).bind(...params) : env.DB.prepare(sql);
  const res = await stmt.all<T>();
  return (res.results ?? []) as T[];
}

export async function qFirst<T = Record<string, unknown>>(env: Env, sql: string, params: unknown[] = []): Promise<T | null> {
  const stmt = params.length > 0 ? env.DB.prepare(sql).bind(...params) : env.DB.prepare(sql);
  const row = await stmt.first<T>();
  return (row ?? null) as T | null;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/* Mapping lignes -> objets API                                        */
/* ------------------------------------------------------------------ */

// Lignes D1 typées souplement : les colonnes proviennent de requêtes SELECT *.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function mapModelRow(r: Row) {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    provider: r.provider,
    provider_slug: r.provider_slug,
    base_url: r.base_url ?? null,
    context_tokens: r.context_tokens ?? null,
    max_output: r.max_output ?? null,
    modalities: parseJson<string[]>(r.modalities_json, ['text']),
    tools: r.tools === 1,
    vision: r.vision === 1,
    reasoning: r.reasoning === 1,
    structured_output: r.structured_output === 1,
    pricing: {
      prompt_per_mtok: r.prompt_per_mtok ?? 0,
      completion_per_mtok: r.completion_per_mtok ?? 0,
      is_free: r.is_free === 1,
    },
    rate_limit: r.rate_limit ?? null,
    daily_limit: r.daily_limit ?? null,
    credits: r.credits ?? null,
    quality_score: r.quality_score ?? 0,
    tags: parseJson<string[]>(r.tags_json, []),
    status: r.status,
    verification_tier: r.verification_tier,
    source_url: r.source_url,
    checked_at: r.checked_at,
    evidence_excerpt: r.evidence_excerpt ?? '',
    data_policy: r.data_policy,
    card_requirement: r.card_requirement,
    eea_status: r.eea_status,
    expires_at: r.expires_at ?? null,
    first_seen: r.first_seen,
    last_changed: r.last_changed,
  };
}

export function mapProviderRow(r: Row) {
  return {
    slug: r.slug,
    name: r.name,
    type: r.type,
    website: r.website ?? null,
    base_url: r.base_url ?? null,
    free_tier: r.free_tier,
    category: r.category,
    signup_requirement: r.signup_requirement,
    openai_compatible: r.openai_compatible === 1,
    anonymous_key: r.anonymous_key === 1,
    needs: parseJson<string[]>(r.needs_json, []),
    key_help_url: r.key_help_url ?? null,
    rate_limit: r.rate_limit ?? null,
    daily_limit: r.daily_limit ?? null,
    credits: r.credits ?? null,
    credits_duration: r.credits_duration ?? null,
    verified: r.verified === 1,
    model_count: r.model_count ?? 0,
    status: r.status,
    verification_tier: r.verification_tier,
    source_url: r.source_url,
    checked_at: r.checked_at,
    evidence_excerpt: r.evidence_excerpt ?? '',
    data_policy: r.data_policy,
    card_requirement: r.card_requirement,
    eea_status: r.eea_status,
    expires_at: r.expires_at ?? null,
  };
}

export function mapNewsRow(r: Row) {
  return {
    id: r.id,
    title: r.title,
    titleOriginal: r.titleOriginal,
    summaryOriginal: r.summaryOriginal ?? '',
    summary_fr: r.summary_fr ?? '',
    lang: r.lang,
    translationStatus: r.translationStatus,
    url: r.url,
    source: r.source,
    source_kind: r.source_kind,
    published_at: r.published_at,
    excerpt: r.excerpt ?? '',
    tags: parseJson<string[]>(r.tags_json, []),
    cluster_id: r.cluster_id ?? '',
    score: r.score ?? 0,
    verification_tier: r.verification_tier,
    checked_at: r.checked_at,
  };
}

export function mapAlertRow(r: Row) {
  return {
    id: r.id,
    kind: r.kind,
    severity: r.severity,
    title: r.title,
    detail: r.detail ?? '',
    entity_ref: r.entity_ref ?? '',
    created_at: r.created_at,
    expires_at: r.expires_at ?? null,
  };
}

export function mapChangeRow(r: Row) {
  return {
    id: r.id,
    date: r.date,
    kind: r.kind,
    entity_ref: r.entity_ref,
    before: r.before ?? null,
    after: r.after ?? null,
    source_url: r.source_url ?? null,
  };
}

export function mapTipRow(r: Row) {
  return {
    id: r.id,
    category: r.category,
    title: r.title,
    body: r.body,
    action: r.action,
    source_url: r.source_url ?? null,
    effort: r.effort,
  };
}

export function mapRunRow(r: Row) {
  return {
    id: r.id,
    source: r.source,
    tier: r.tier,
    ok: r.ok === 1,
    http_status: r.http_status ?? null,
    ms: r.ms ?? 0,
    items: r.items ?? 0,
    error: r.error ?? null,
    ran_at: r.ran_at,
  };
}

/* ------------------------------------------------------------------ */
/* Modèles                                                             */
/* ------------------------------------------------------------------ */

export interface ModelQuery {
  q?: string;
  free?: boolean;
  tools?: boolean;
  vision?: boolean;
  reasoning?: boolean;
  noCard?: boolean;
  minCtx?: number;
  eea?: string;
  provider?: string;
  status?: string;
  sort?: string;
  limit: number;
  offset: number;
}

const MODEL_SORTS: Record<string, string> = {
  quality: 'm.quality_score DESC, m.context_tokens DESC, m.id ASC',
  context: 'm.context_tokens DESC, m.quality_score DESC, m.id ASC',
  recent: 'm.last_changed DESC, m.quality_score DESC',
  name: 'm.name COLLATE NOCASE ASC',
};

function modelWhere(query: ModelQuery): { clause: string; params: unknown[] } {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    const fts = ftsQuery(query.q);
    if (fts) {
      where.push('m.rowid IN (SELECT rowid FROM models_fts WHERE models_fts MATCH ?)');
      params.push(fts);
    }
  }
  if (query.free) where.push('m.is_free = 1');
  if (query.tools) where.push('m.tools = 1');
  if (query.vision) where.push('m.vision = 1');
  if (query.reasoning) where.push('m.reasoning = 1');
  if (query.noCard) where.push("m.card_requirement = 'none'");
  if (typeof query.minCtx === 'number' && query.minCtx > 0) {
    where.push('m.context_tokens >= ?');
    params.push(query.minCtx);
  }
  if (query.eea) {
    where.push('m.eea_status = ?');
    params.push(query.eea);
  }
  if (query.provider) {
    where.push('m.provider_slug = ?');
    params.push(query.provider);
  }
  if (query.status) {
    where.push('m.status = ?');
    params.push(query.status);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listModels(env: Env, query: ModelQuery) {
  const { clause, params } = modelWhere(query);
  const order = MODEL_SORTS[query.sort ?? 'quality'] ?? MODEL_SORTS.quality!;
  const rows = await qAll<Row>(
    env,
    `SELECT m.* FROM models m ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, query.limit, query.offset],
  );
  const total = await qFirst<{ c: number }>(env, `SELECT COUNT(*) AS c FROM models m ${clause}`, params);
  return { items: rows.map(mapModelRow), total: total?.c ?? 0 };
}

export async function getModel(env: Env, id: string) {
  const row = await qFirst<Row>(env, 'SELECT * FROM models WHERE id = ?', [id]);
  return row ? mapModelRow(row) : null;
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

export async function listProviders(env: Env, opts: { q?: string; eea?: string; free?: boolean; limit: number; offset: number }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.q) {
    where.push('(name LIKE ? OR slug LIKE ?)');
    params.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  if (opts.eea) {
    where.push('eea_status = ?');
    params.push(opts.eea);
  }
  if (opts.free) where.push("free_tier IN ('truly_free','free_models')");
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await qAll<Row>(env, `SELECT * FROM providers ${clause} ORDER BY model_count DESC, name ASC LIMIT ? OFFSET ?`, [
    ...params,
    opts.limit,
    opts.offset,
  ]);
  const total = await qFirst<{ c: number }>(env, `SELECT COUNT(*) AS c FROM providers ${clause}`, params);
  return { items: rows.map(mapProviderRow), total: total?.c ?? 0 };
}

/* ------------------------------------------------------------------ */
/* Actualités                                                          */
/* ------------------------------------------------------------------ */

export async function listNews(
  env: Env,
  opts: { lang?: string; q?: string; tag?: string; source?: string; limit: number; offset: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.lang === 'fr' || opts.lang === 'en') {
    where.push('n.lang = ?');
    params.push(opts.lang);
  }
  if (opts.q) {
    const fts = ftsQuery(opts.q);
    if (fts) {
      where.push('n.rowid IN (SELECT rowid FROM news_fts WHERE news_fts MATCH ?)');
      params.push(fts);
    }
  }
  if (opts.tag) {
    where.push('n.tags_json LIKE ?');
    params.push(`%"${opts.tag}"%`);
  }
  if (opts.source) {
    where.push('n.source = ?');
    params.push(opts.source);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await qAll<Row>(
    env,
    `SELECT n.* FROM news n ${clause} ORDER BY n.published_at DESC, n.score DESC LIMIT ? OFFSET ?`,
    [...params, opts.limit, opts.offset],
  );
  const total = await qFirst<{ c: number }>(env, `SELECT COUNT(*) AS c FROM news n ${clause}`, params);
  return { items: rows.map(mapNewsRow), total: total?.c ?? 0 };
}

/* ------------------------------------------------------------------ */
/* Changelog / alertes / tips / santé                                  */
/* ------------------------------------------------------------------ */

export async function listChangelog(env: Env, opts: { days: number; limit: number }) {
  const since = new Date(Date.now() - opts.days * 86_400_000).toISOString();
  const rows = await qAll<Row>(env, 'SELECT * FROM changelog WHERE date >= ? ORDER BY date DESC LIMIT ?', [since, opts.limit]);
  return rows.map(mapChangeRow);
}

export async function listAlerts(env: Env, opts: { limit: number; severity?: string; kind?: string }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.severity) {
    where.push('severity = ?');
    params.push(opts.severity);
  }
  if (opts.kind) {
    where.push('kind = ?');
    params.push(opts.kind);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await qAll<Row>(env, `SELECT * FROM alerts ${clause} ORDER BY created_at DESC LIMIT ?`, [...params, opts.limit]);
  return rows.map(mapAlertRow);
}

export async function listTips(env: Env) {
  const rows = await qAll<Row>(env, 'SELECT * FROM tips ORDER BY category ASC, id ASC');
  return rows.map(mapTipRow);
}

export async function listHealth(env: Env) {
  const rows = await qAll<Row>(env, 'SELECT * FROM health ORDER BY ran_at DESC, source ASC');
  return rows.map(mapRunRow);
}

export async function getMeta(env: Env): Promise<Record<string, unknown> | null> {
  const row = await qFirst<{ value_json: string }>(env, 'SELECT value_json FROM meta WHERE key = ?', ['meta']);
  return row ? parseJson<Record<string, unknown>>(row.value_json, {}) : null;
}

/**
 * Date de génération du snapshot : meta.generated_at si présent, sinon ISO courant.
 * Garantit que /api/tips, /api/alerts et /api/changelog restent valides (Zod) même sans meta.
 */
export async function getGeneratedAt(env: Env): Promise<string> {
  const meta = await getMeta(env);
  const value = meta?.generated_at;
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : new Date().toISOString();
}

export async function setMeta(env: Env, key: string, value: unknown, now: string): Promise<void> {
  await env.DB.prepare('INSERT INTO meta (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), now)
    .run();
}
