import {
  AlertSchema,
  ChangeEntrySchema,
  MetaFileSchema,
  ModelOfferSchema,
  NewsItemSchema,
  ProviderSchema,
  SourceRunSchema,
  TipSchema,
  type Alert,
  type ChangeEntry,
  type MetaFile,
  type ModelOffer,
  type NewsItem,
  type Provider,
  type SourceRun,
  type Tip,
} from '../../packages/core/src/schema';
import type { Env } from './types';
import { setMeta } from './db';

export type DatasetName = 'models' | 'providers' | 'news' | 'changelog' | 'alerts' | 'tips' | 'health';

export const DATASETS: DatasetName[] = ['models', 'providers', 'news', 'changelog', 'alerts', 'tips', 'health'];

/** D1 Free : 100 paramètres liés maximum par requête -> chunking automatique. */
export const MAX_BOUND_PARAMS = 100;
const MAX_STATEMENTS_PER_BATCH = 40;

const COLS = {
  models: [
    'id', 'slug', 'name', 'provider', 'provider_slug', 'base_url', 'context_tokens', 'max_output',
    'modalities_json', 'tools', 'vision', 'reasoning', 'structured_output', 'is_free', 'prompt_per_mtok',
    'completion_per_mtok', 'rate_limit', 'daily_limit', 'credits', 'quality_score', 'tags_json', 'status',
    'verification_tier', 'source_url', 'checked_at', 'evidence_excerpt', 'data_policy', 'card_requirement',
    'eea_status', 'expires_at', 'first_seen', 'last_changed', 'run_id',
  ],
  providers: [
    'slug', 'name', 'type', 'website', 'base_url', 'free_tier', 'category', 'signup_requirement',
    'openai_compatible', 'anonymous_key', 'needs_json', 'key_help_url', 'rate_limit', 'daily_limit', 'credits',
    'credits_duration', 'verified', 'model_count', 'status', 'verification_tier', 'source_url', 'checked_at',
    'evidence_excerpt', 'data_policy', 'card_requirement', 'eea_status', 'expires_at', 'run_id',
  ],
  news: [
    'id', 'title', 'titleOriginal', 'summaryOriginal', 'summary_fr', 'lang', 'translationStatus', 'url', 'source',
    'source_kind', 'published_at', 'excerpt', 'tags_json', 'cluster_id', 'score', 'verification_tier', 'checked_at',
    'run_id',
  ],
  changelog: ['id', 'date', 'kind', 'entity_ref', 'before', 'after', 'source_url', 'run_id'],
  alerts: ['id', 'kind', 'severity', 'title', 'detail', 'entity_ref', 'created_at', 'expires_at', 'run_id'],
  tips: ['id', 'category', 'title', 'body', 'action', 'source_url', 'effort', 'run_id'],
  health: ['id', 'source', 'tier', 'ok', 'http_status', 'ms', 'items', 'error', 'ran_at', 'run_id'],
} as const;

const PK: Record<DatasetName, string> = {
  models: 'id',
  providers: 'slug',
  news: 'id',
  changelog: 'id',
  alerts: 'id',
  tips: 'id',
  health: 'id',
};

const b = (v: boolean): number => (v ? 1 : 0);
const n = (v: number | null | undefined): number | null => (v == null ? null : v);

function modelRow(m: ModelOffer, runId: string): unknown[] {
  return [
    m.id, m.slug, m.name, m.provider, m.provider_slug, m.base_url ?? null, n(m.context_tokens), n(m.max_output),
    JSON.stringify(m.modalities), b(m.tools), b(m.vision), b(m.reasoning), b(m.structured_output), b(m.pricing.is_free),
    m.pricing.prompt_per_mtok, m.pricing.completion_per_mtok, m.rate_limit ?? null, m.daily_limit ?? null, m.credits ?? null,
    m.quality_score, JSON.stringify(m.tags), m.status, m.verification_tier, m.source_url, m.checked_at, m.evidence_excerpt,
    m.data_policy, m.card_requirement, m.eea_status, m.expires_at ?? null, m.first_seen, m.last_changed, runId,
  ];
}

function providerRow(p: Provider, runId: string): unknown[] {
  return [
    p.slug, p.name, p.type, p.website ?? null, p.base_url ?? null, p.free_tier, p.category, p.signup_requirement,
    b(p.openai_compatible), b(p.anonymous_key), JSON.stringify(p.needs), p.key_help_url ?? null, p.rate_limit ?? null,
    p.daily_limit ?? null, p.credits ?? null, p.credits_duration ?? null, b(p.verified), p.model_count, p.status,
    p.verification_tier, p.source_url, p.checked_at, p.evidence_excerpt, p.data_policy, p.card_requirement, p.eea_status,
    p.expires_at ?? null, runId,
  ];
}

function newsRow(i: NewsItem, runId: string): unknown[] {
  return [
    i.id, i.title, i.titleOriginal, i.summaryOriginal, i.summary_fr, i.lang, i.translationStatus, i.url, i.source,
    i.source_kind, i.published_at, i.excerpt, JSON.stringify(i.tags), i.cluster_id, i.score, i.verification_tier,
    i.checked_at, runId,
  ];
}

function changeRow(c: ChangeEntry, runId: string): unknown[] {
  return [c.id, c.date, c.kind, c.entity_ref, c.before ?? null, c.after ?? null, c.source_url ?? null, runId];
}

function alertRow(a: Alert, runId: string): unknown[] {
  return [a.id, a.kind, a.severity, a.title, a.detail, a.entity_ref, a.created_at, a.expires_at ?? null, runId];
}

function tipRow(t: Tip, runId: string): unknown[] {
  return [t.id, t.category, t.title, t.body, t.action, t.source_url ?? null, t.effort, runId];
}

function healthRow(h: SourceRun, runId: string): unknown[] {
  return [h.id, h.source, h.tier, b(h.ok), h.http_status ?? null, h.ms, h.items, h.error ?? null, h.ran_at, runId];
}

const ROW_BUILDERS: Record<DatasetName, (item: never, runId: string) => unknown[]> = {
  models: modelRow as (item: never, runId: string) => unknown[],
  providers: providerRow as (item: never, runId: string) => unknown[],
  news: newsRow as (item: never, runId: string) => unknown[],
  changelog: changeRow as (item: never, runId: string) => unknown[],
  alerts: alertRow as (item: never, runId: string) => unknown[],
  tips: tipRow as (item: never, runId: string) => unknown[],
  health: healthRow as (item: never, runId: string) => unknown[],
};

const SCHEMAS = {
  models: ModelOfferSchema,
  providers: ProviderSchema,
  news: NewsItemSchema,
  changelog: ChangeEntrySchema,
  alerts: AlertSchema,
  tips: TipSchema,
  health: SourceRunSchema,
} as const;

export interface ValidationIssue {
  dataset: string;
  index: number;
  path: string;
  message: string;
}

export function validateDataset(dataset: DatasetName, items: unknown[]): { ok: boolean; value: unknown[]; issues: ValidationIssue[] } {
  const schema = SCHEMAS[dataset];
  const issues: ValidationIssue[] = [];
  const value: unknown[] = [];
  items.forEach((item, index) => {
    const parsed = schema.safeParse(item);
    if (parsed.success) {
      value.push(parsed.data);
    } else {
      const first = parsed.error.issues[0];
      issues.push({
        dataset,
        index,
        path: first?.path?.join('.') ?? '',
        message: first?.message ?? 'invalide',
      });
    }
  });
  return { ok: issues.length === 0, value, issues: issues.slice(0, 20) };
}

/** Construit les statements INSERT ... ON CONFLICT pour un lot de lignes. */
export function buildUpsertStatements(env: Env, dataset: DatasetName, rows: unknown[][], cols: readonly string[]) {
  const perRow = cols.length;
  const rowsPerStmt = Math.max(1, Math.floor(MAX_BOUND_PARAMS / perRow));
  const placeholders = `(${cols.map(() => '?').join(', ')})`;
  const updates = cols.filter((c) => c !== PK[dataset]).map((c) => `${c} = excluded.${c}`).join(', ');
  const stmts: Array<{ sql: string; params: unknown[] }> = [];

  for (let i = 0; i < rows.length; i += rowsPerStmt) {
    const chunk = rows.slice(i, i + rowsPerStmt);
    const sql = `INSERT INTO ${dataset} (${cols.join(', ')}) VALUES ${chunk.map(() => placeholders).join(', ')} ON CONFLICT(${PK[dataset]}) DO UPDATE SET ${updates}`;
    const params = chunk.flat();
    stmts.push({ sql, params });
  }
  return stmts;
}

export async function ingestDataset(
  env: Env,
  dataset: DatasetName,
  items: unknown[],
  opts: { runId: string; replace?: boolean },
): Promise<{ inserted: number; deleted: number }> {
  const cols = COLS[dataset];
  const rows = items.map((item) => ROW_BUILDERS[dataset](item as never, opts.runId));

  let deleted = 0;
  if (opts.replace) {
    const res = await env.DB.prepare(`DELETE FROM ${dataset} WHERE run_id <> ?`).bind(opts.runId).run();
    deleted = res.meta?.changes ?? 0;
  }

  const stmts = buildUpsertStatements(env, dataset, rows, cols);
  for (let i = 0; i < stmts.length; i += MAX_STATEMENTS_PER_BATCH) {
    const batch = stmts.slice(i, i + MAX_STATEMENTS_PER_BATCH).map((s) => env.DB.prepare(s.sql).bind(...s.params));
    if (batch.length > 0) await env.DB.batch(batch);
  }
  return { inserted: rows.length, deleted };
}

export interface IngestPayload {
  dataset?: DatasetName;
  items?: unknown[];
  replace?: boolean;
  meta?: unknown;
  snapshot?: Record<string, unknown>;
}

export interface IngestResult {
  ok: boolean;
  run_id: string;
  datasets: Record<string, { inserted: number; deleted: number }>;
  errors: ValidationIssue[];
}

/** Ingestion complète : dataset unique (recommandé, chunké) ou snapshot complet. */
export async function ingestPayload(env: Env, payload: IngestPayload, runId: string, now: string): Promise<IngestResult> {
  const result: IngestResult = { ok: true, run_id: runId, datasets: {}, errors: [] };
  const errors: ValidationIssue[] = [];

  const handle = async (dataset: DatasetName, items: unknown[], replace: boolean) => {
    const check = validateDataset(dataset, items);
    if (!check.ok) {
      errors.push(...check.issues);
      return;
    }
    const res = await ingestDataset(env, dataset, check.value, { runId, replace });
    const prev = result.datasets[dataset] ?? { inserted: 0, deleted: 0 };
    result.datasets[dataset] = { inserted: prev.inserted + res.inserted, deleted: prev.deleted + res.deleted };
  };

  if (payload.dataset) {
    if (!DATASETS.includes(payload.dataset)) {
      errors.push({ dataset: String(payload.dataset), index: 0, path: 'dataset', message: `Dataset inconnu (attendu : ${DATASETS.join(', ')})` });
    } else {
      await handle(payload.dataset, Array.isArray(payload.items) ? payload.items : [], payload.replace === true);
    }
  }

  if (payload.snapshot && typeof payload.snapshot === 'object') {
    for (const dataset of DATASETS) {
      const items = payload.snapshot[dataset];
      if (Array.isArray(items)) await handle(dataset, items, payload.replace !== false);
    }
    if (payload.snapshot.meta !== undefined) payload.meta = payload.snapshot.meta;
  }

  if (payload.meta !== undefined) {
    const parsed = MetaFileSchema.safeParse(payload.meta);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      errors.push({ dataset: 'meta', index: 0, path: first?.path?.join('.') ?? '', message: first?.message ?? 'invalide' });
    } else {
      await setMeta(env, 'meta', parsed.data, now);
      result.datasets.meta = { inserted: 1, deleted: 0 };
    }
  }

  if (errors.length > 0) {
    result.ok = false;
    result.errors = errors.slice(0, 25);
  }
  return result;
}

export type { MetaFile };
