import type { ModelOffer, Provider } from '../../../packages/core/src/schema';
import { computeQualityScore } from '../../../packages/core/src/scoring';
import { getJson, withSource, type Ctx } from '../context';
import { mapCardRequirement, slugify, truncate } from './util';

interface FlModel {
  id?: string;
  name?: string;
  key?: string;
  kind?: string;
  context?: string;
  context_tokens?: number | null;
  vision?: boolean;
}

interface FlProvider {
  slug?: string;
  name?: string;
  type?: string;
  url?: string;
  website?: string | null;
  base_url?: string | null;
  free_tier?: string;
  category?: string | null;
  signup_requirement?: string;
  verified?: boolean;
  rate_limit?: string | null;
  daily_limit?: string | null;
  credits?: string | number | null;
  credits_duration?: string | null;
  openai_compatible?: boolean;
  openai_base_url?: string | null;
  needs?: string[];
  anonymous_key?: boolean;
  key_help_url?: string | null;
  models?: FlModel[];
}

interface FlCatalog {
  generated_at?: string;
  updated_at?: string;
  provider_count?: number;
  model_count?: number;
  providers?: FlProvider[];
}

export interface FreeLlmResult {
  providers: Provider[];
  models: ModelOffer[];
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function httpOrNull(v: unknown): string | null {
  const s = strOrNull(v);
  return s && /^https?:\/\//i.test(s) ? s : null;
}

/** Collecte Free-LLM.com (103 providers, ~580 modèles, vérifié chaque nuit). */
export async function collectFreeLLM(ctx: Ctx): Promise<FreeLlmResult> {
  const url = 'https://free-llm.com/catalog.json';
  const providers: Provider[] = [];
  const models: ModelOffer[] = [];

  await withSource(ctx, { id: 'free_llm_catalog', source: 'Free-LLM catalog.json', tier: 1, url }, async () => {
    const doc = await getJson<FlCatalog>(url, { maxBytes: 3 * 1024 * 1024, timeoutMs: 15_000 });
    const list = Array.isArray(doc.providers) ? doc.providers : [];

    for (const p of list) {
      const slug = slugify(p.slug ?? p.name ?? '');
      const name = strOrNull(p.name);
      if (!slug || !name) continue;

      const card = mapCardRequirement(p.signup_requirement, p.free_tier);
      const providerModels = Array.isArray(p.models) ? p.models : [];
      const baseUrl = httpOrNull(p.openai_base_url) ?? httpOrNull(p.base_url);
      const website = httpOrNull(p.website) ?? httpOrNull(p.url);
      const rateLimit = strOrNull(p.rate_limit);
      const dailyLimit = strOrNull(p.daily_limit);

      providers.push({
        slug,
        name,
        type: strOrNull(p.type) ?? 'API',
        website,
        base_url: baseUrl,
        free_tier: strOrNull(p.free_tier) ?? 'unknown',
        category: strOrNull(p.category) ?? 'unknown',
        signup_requirement: strOrNull(p.signup_requirement) ?? 'unknown',
        openai_compatible: p.openai_compatible === true,
        anonymous_key: p.anonymous_key === true,
        needs: Array.isArray(p.needs) ? p.needs.filter((n): n is string => typeof n === 'string') : [],
        key_help_url: httpOrNull(p.key_help_url),
        rate_limit: rateLimit,
        daily_limit: dailyLimit,
        credits: strOrNull(p.credits),
        credits_duration: strOrNull(p.credits_duration),
        verified: p.verified === true,
        model_count: providerModels.length,
        status: 'active',
        verification_tier: 'verified_api',
        source_url: `https://free-llm.com/provider/${slug}`,
        checked_at: ctx.now,
        evidence_excerpt: truncate(
          `Free-LLM: free_tier=${p.free_tier ?? 'n/a'}, signup=${p.signup_requirement ?? 'n/a'}, rate_limit=${rateLimit ?? 'n/a'}, daily_limit=${dailyLimit ?? 'n/a'}, verified=${p.verified === true}`,
        ),
        data_policy: 'unknown',
        card_requirement: card,
        eea_status: 'unknown',
        expires_at: null,
      });

      for (const m of providerModels) {
        const key = strOrNull(m.key) ?? strOrNull(m.id);
        if (!key) continue;
        const modelName = strOrNull(m.name) ?? key;
        const contextTokens = typeof m.context_tokens === 'number' ? m.context_tokens : null;
        const vision = m.vision === true;
        const quality = computeQualityScore({
          contextTokens,
          tools: false,
          reasoning: false,
          vision,
          structuredOutput: false,
          freeNoCard: card === 'none',
          rateLimit,
          providerSlug: slug,
          hasDocumentedQuota: Boolean(rateLimit || dailyLimit || p.credits),
          hasDocumentedDataPolicy: false,
        });
        models.push({
          id: `${slug}/${key}`,
          slug: `${slug}/${key}`,
          name: modelName,
          provider: name,
          provider_slug: slug,
          base_url: baseUrl,
          context_tokens: contextTokens,
          max_output: null,
          modalities: vision ? ['text', 'image'] : ['text'],
          tools: false,
          vision,
          reasoning: false,
          structured_output: false,
          pricing: { prompt_per_mtok: 0, completion_per_mtok: 0, is_free: true },
          rate_limit: rateLimit,
          daily_limit: dailyLimit,
          credits: strOrNull(p.credits),
          verification_tier: 'verified_api',
          source_url: `https://free-llm.com/provider/${slug}`,
          checked_at: ctx.now,
          evidence_excerpt: truncate(
            `Free-LLM: model=${key}, context=${m.context ?? contextTokens ?? 'n/a'}, provider free_tier=${p.free_tier ?? 'n/a'}, rate_limit=${rateLimit ?? 'n/a'}`,
          ),
          data_policy: 'unknown',
          card_requirement: card,
          eea_status: 'unknown',
          expires_at: null,
          quality_score: quality,
          tags: ['free', 'free-llm', strOrNull(m.kind) ?? 'chat', ...(vision ? ['vision'] : [])],
          status: 'active',
          first_seen: ctx.now,
          last_changed: ctx.now,
        });
      }
    }
    return { items: models.length, value: null };
  });

  return { providers, models };
}
