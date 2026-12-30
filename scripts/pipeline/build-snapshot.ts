import type {
  Alert,
  ChangeEntry,
  MetaFile,
  ModelOffer,
  NewsItem,
  Provider,
  SourceRun,
  TranslationsCache,
} from '../../packages/core/src/schema';
import { assignClusters } from '../../packages/core/src/cluster';
import { dedupeNews } from '../../packages/core/src/dedup';

/** Fusionne les enrichissements ClawLabsAI dans les offres OpenRouter (même id). */
export function mergeClawLabs(orModels: ModelOffer[], clawById: Map<string, ModelOffer>): ModelOffer[] {
  return orModels.map((m) => {
    const claw = clawById.get(m.id);
    if (!claw) return m;
    return {
      ...m,
      rate_limit: claw.rate_limit ?? m.rate_limit,
      data_policy: claw.data_policy !== 'unknown' ? claw.data_policy : m.data_policy,
      expires_at: claw.expires_at ?? m.expires_at,
      status: claw.status !== 'unknown' ? claw.status : m.status,
      quality_score: Math.max(m.quality_score, claw.quality_score),
      tags: [...new Set([...m.tags, 'clawlabs'])],
      evidence_excerpt: `${m.evidence_excerpt} | ${claw.evidence_excerpt}`.slice(0, 400),
    };
  });
}

export interface DiffResult {
  changelog: ChangeEntry[];
  alerts: Alert[];
}

/** Diff déterministe entre l'ancien et le nouveau catalogue de modèles. */
export function diffModels(prev: ModelOffer[], next: ModelOffer[], now: string): DiffResult {
  const prevById = new Map(prev.map((m) => [m.id, m]));
  const nextById = new Map(next.map((m) => [m.id, m]));
  const changelog: ChangeEntry[] = [];
  const alerts: Alert[] = [];
  const day = now.slice(0, 10);

  for (const m of next) {
    const before = prevById.get(m.id);
    if (!before) {
      changelog.push({
        id: `c_add_${m.id}_${day}`,
        date: now,
        kind: 'added',
        entity_ref: m.id,
        before: null,
        after: `${m.name} (${m.provider})`,
        source_url: m.source_url,
      });
      if (prev.length > 0) {
        alerts.push({
          id: `a_add_${m.id}_${day}`,
          kind: 'added',
          severity: 'info',
          title: `Nouveau modèle gratuit : ${m.name}`,
          detail: `${m.provider} · contexte ${m.context_tokens ? Math.round(m.context_tokens / 1000) + 'k' : 'n/a'} · score ${m.quality_score}/100`,
          entity_ref: m.id,
          created_at: now,
          expires_at: null,
        });
      }
      continue;
    }
    if (before.status !== m.status) {
      changelog.push({
        id: `c_status_${m.id}_${day}`,
        date: now,
        kind: 'status',
        entity_ref: m.id,
        before: before.status,
        after: m.status,
        source_url: m.source_url,
      });
      if (m.status === 'dead' || m.status === 'degraded') {
        alerts.push({
          id: `a_status_${m.id}_${day}`,
          kind: 'outage',
          severity: m.status === 'dead' ? 'crit' : 'warn',
          title: `${m.name} : statut ${m.status}`,
          detail: `Passage de ${before.status} à ${m.status}.`,
          entity_ref: m.id,
          created_at: now,
          expires_at: null,
        });
      }
    }
    if (before.pricing.is_free !== m.pricing.is_free) {
      changelog.push({
        id: `c_price_${m.id}_${day}`,
        date: now,
        kind: 'price',
        entity_ref: m.id,
        before: before.pricing.is_free ? 'gratuit' : `${before.pricing.prompt_per_mtok} $/Mtok`,
        after: m.pricing.is_free ? 'gratuit' : `${m.pricing.prompt_per_mtok} $/Mtok`,
        source_url: m.source_url,
      });
      if (!m.pricing.is_free) {
        alerts.push({
          id: `a_price_${m.id}_${day}`,
          kind: 'price_drop',
          severity: 'warn',
          title: `Fin de gratuité possible : ${m.name}`,
          detail: `Prix d’entrée désormais ${m.pricing.prompt_per_mtok} $/Mtok.`,
          entity_ref: m.id,
          created_at: now,
          expires_at: null,
        });
      }
    }
  }

  for (const m of prev) {
    if (nextById.has(m.id)) continue;
    changelog.push({
      id: `c_del_${m.id}_${day}`,
      date: now,
      kind: 'removed',
      entity_ref: m.id,
      before: `${m.name} (${m.provider})`,
      after: null,
      source_url: m.source_url,
    });
    alerts.push({
      id: `a_del_${m.id}_${day}`,
      kind: 'removed',
      severity: 'warn',
      title: `Retiré du catalogue gratuit : ${m.name}`,
      detail: `Présent dans le snapshot précédent, absent aujourd’hui.`,
      entity_ref: m.id,
      created_at: now,
      expires_at: null,
    });
  }

  return { changelog, alerts };
}

/** Alertes de fin de promo / crédits d'essai. */
export function buildTimeAlerts(models: ModelOffer[], providers: Provider[], now: string): Alert[] {
  const nowMs = Date.parse(now);
  const alerts: Alert[] = [];

  for (const m of models) {
    if (!m.expires_at) continue;
    const exp = Date.parse(m.expires_at);
    if (!Number.isFinite(exp)) continue;
    const days = Math.ceil((exp - nowMs) / 86_400_000);
    if (days < 0 || days > 21) continue;
    alerts.push({
      id: `a_exp_${m.id}`,
      kind: 'promo',
      severity: days <= 3 ? 'crit' : 'warn',
      title: `Fin de gratuité dans ${days} j : ${m.name}`,
      detail: `Expiration annoncée au ${m.expires_at.slice(0, 10)} (source : ${m.source_url}).`,
      entity_ref: m.id,
      created_at: now,
      expires_at: m.expires_at,
    });
  }

  for (const p of providers) {
    if (p.free_tier !== 'trial_credits') continue;
    if (alerts.length > 120) break;
    alerts.push({
      id: `a_trial_${p.slug}`,
      kind: 'promo',
      severity: 'info',
      title: `Crédits d’essai : ${p.name}`,
      detail: [p.credits ? `crédits : ${p.credits}` : null, p.credits_duration ? `durée : ${p.credits_duration}` : null, p.card_requirement === 'card_trial' ? 'carte bancaire requise' : 'sans carte']
        .filter(Boolean)
        .join(' · '),
      entity_ref: p.slug,
      created_at: now,
      expires_at: null,
    });
  }

  return alerts;
}

/** Finalise les actualités : déduplication, clustering, tri, plafond. */
export function finalizeNews(items: NewsItem[], maxItems = 260, maxPerSource = 12): NewsItem[] {
  const deduped = dedupeNews(items);
  const clustered = assignClusters(deduped) as NewsItem[];
  const sorted = clustered.sort((a, b) => b.score - a.score || b.published_at.localeCompare(a.published_at));
  // Diversité des sources : plafond par source pour éviter qu'un flux domine le fil.
  const perSource = new Map<string, number>();
  const balanced: NewsItem[] = [];
  for (const item of sorted) {
    const count = perSource.get(item.source) ?? 0;
    if (count >= maxPerSource) continue;
    perSource.set(item.source, count + 1);
    balanced.push(item);
    if (balanced.length >= maxItems) break;
  }
  return balanced;
}

export function buildHealth(runs: SourceRun[], now: string) {
  const ok = runs.filter((r) => r.ok).length;
  return {
    generated_at: now,
    runs: [...runs].sort((a, b) => Number(b.ok) - Number(a.ok) || a.source.localeCompare(b.source)),
    summary: { total: runs.length, ok, failed: runs.length - ok },
  };
}

export function buildMeta(args: {
  now: string;
  models: ModelOffer[];
  providers: Provider[];
  news: NewsItem[];
  alerts: Alert[];
  changelog: ChangeEntry[];
  runs: SourceRun[];
  tips: number;
  translations: { translated: number; untranslated: number; cache_size: number };
}): MetaFile {
  const okCount = args.runs.filter((r) => r.ok).length;
  return {
    generated_at: args.now,
    reference_date: args.now.slice(0, 10),
    source_count: args.runs.length,
    ok_count: okCount,
    fail_count: args.runs.length - okCount,
    counts: {
      models: args.models.length,
      free_models: args.models.filter((m) => m.pricing.is_free).length,
      providers: args.providers.length,
      news: args.news.length,
      alerts: args.alerts.length,
      changelog: args.changelog.length,
      tips: args.tips,
    },
    degraded: okCount < Math.max(3, Math.ceil(args.runs.length * 0.5)),
    translations: args.translations,
  };
}

/** Format compatible OpenAI / OmniRoute / free-llm-proxy-router. */
export function buildFreeModelsApi(models: ModelOffer[], now: string) {
  return {
    object: 'list',
    generated_at: now,
    data: models
      .filter((m) => m.pricing.is_free && m.status === 'active')
      .map((m) => ({
        id: m.id,
        object: 'model',
        owned_by: m.provider,
        provider: m.provider_slug,
        context_length: m.context_tokens,
        max_output_tokens: m.max_output ?? null,
        supports_tools: m.tools,
        supports_vision: m.vision,
        supports_reasoning: m.reasoning,
        rate_limit: m.rate_limit ?? null,
        source_url: m.source_url,
        checked_at: m.checked_at,
      })),
  };
}

export type { TranslationsCache };
