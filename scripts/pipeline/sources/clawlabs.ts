import type { ModelOffer } from '../../../packages/core/src/schema';
import { computeQualityScore } from '../../../packages/core/src/scoring';
import { getJson, withSource, type Ctx } from '../context';
import { mapDataPolicy, providerLabel, truncate } from './util';

interface ClawModel {
  id: string;
  name?: string;
  provider?: string;
  context_window?: number | null;
  max_output?: number | null;
  modalities?: string[];
  output_modalities?: string[];
  supports_tools?: boolean;
  supports_structured_outputs?: boolean;
  rate_limit?: string | null;
  expires?: string | null;
  source?: string;
  score?: number | null;
  quality?: number | null;
  data_use?: string | null;
  served_by?: string[];
  health?: string | null;
  kind?: string | null;
  arena?: { overall?: number | null } | null;
}

interface ClawDoc {
  updated_at?: string;
  total_free_models?: number;
  models?: ClawModel[];
}

export interface ClawLabsResult {
  models: ModelOffer[];
  byId: Map<string, ModelOffer>;
  updatedAt: string | null;
}

/** Collecte ClawLabsAI/free-ai-models (score qualité, politique de données, limites). */
export async function collectClawLabs(ctx: Ctx): Promise<ClawLabsResult> {
  const url = 'https://raw.githubusercontent.com/ClawLabsAI/free-ai-models/main/data/models.json';
  const byId = new Map<string, ModelOffer>();
  let updatedAt: string | null = null;

  const value = await withSource(ctx, { id: 'clawlabs_free_models', source: 'ClawLabsAI free-ai-models', tier: 1, url }, async () => {
    const doc = await getJson<ClawDoc>(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 12_000 });
    updatedAt = doc.updated_at ?? null;
    const list = Array.isArray(doc.models) ? doc.models : [];
    const models: ModelOffer[] = [];

    for (const m of list) {
      if (!m || typeof m.id !== 'string') continue;
      const prefix = m.id.split('/')[0] ?? 'unknown';
      const contextTokens = m.context_window ?? null;
      const tools = m.supports_tools === true;
      const modalities = [...new Set([...(m.modalities ?? ['text']), ...(m.output_modalities ?? ['text'])])];
      const vision = modalities.includes('image');
      const benchmark = typeof m.quality === 'number' ? m.quality : typeof m.score === 'number' ? m.score : null;
      const quality = computeQualityScore({
        contextTokens,
        tools,
        reasoning: false,
        vision,
        structuredOutput: m.supports_structured_outputs === true,
        benchmark,
        freeNoCard: true,
        rateLimit: m.rate_limit ?? null,
        providerSlug: 'openrouter',
        hasDocumentedQuota: Boolean(m.rate_limit),
        hasDocumentedDataPolicy: false,
      });
      const offer: ModelOffer = {
        id: m.id,
        slug: m.id.replace(/:free$/i, ''),
        name: (m.name ?? m.id).replace(/\s*\(free\)\s*$/i, '').trim(),
        provider: m.provider ?? providerLabel(prefix),
        provider_slug: 'openrouter',
        base_url: 'https://openrouter.ai/api/v1',
        context_tokens: contextTokens,
        max_output: m.max_output ?? null,
        modalities,
        tools,
        vision,
        reasoning: false,
        structured_output: m.supports_structured_outputs === true,
        pricing: { prompt_per_mtok: 0, completion_per_mtok: 0, is_free: true },
        rate_limit: m.rate_limit ?? null,
        daily_limit: null,
        credits: null,
        verification_tier: 'community_feed',
        source_url: m.source ?? `https://openrouter.ai/${m.id}`,
        checked_at: ctx.now,
        evidence_excerpt: truncate(`ClawLabsAI: score=${m.score ?? 'n/a'}, quality=${m.quality ?? 'n/a'}, data_use=${m.data_use ?? 'n/a'}, rate_limit=${m.rate_limit ?? 'n/a'}`),
        data_policy: mapDataPolicy(m.data_use),
        card_requirement: 'none',
        eea_status: 'unknown',
        expires_at: m.expires && !Number.isNaN(Date.parse(m.expires)) ? new Date(m.expires).toISOString() : null,
        quality_score: quality,
        tags: ['free', 'openrouter', ...(tools ? ['tools'] : []), ...(vision ? ['vision'] : []), ...(m.health === 'ok' ? ['healthy'] : [])],
        status: m.health === 'ok' ? 'active' : m.health ? 'degraded' : 'unknown',
        first_seen: ctx.now,
        last_changed: ctx.now,
      };
      byId.set(offer.id, offer);
      models.push(offer);
    }
    return { items: models.length, value: models };
  });

  return { models: value ?? [], byId, updatedAt };
}
