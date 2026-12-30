import type { ModelOffer, Provider } from '../../../packages/core/src/schema';
import { computeQualityScore } from '../../../packages/core/src/scoring';
import { getJson, withSource, type Ctx } from '../context';
import { emptyProvider, providerLabel, truncate } from './util';

interface OrModel {
  id: string;
  name?: string;
  created?: number;
  context_length?: number;
  architecture?: { input_modalities?: string[]; output_modalities?: string[]; modality?: string };
  pricing?: { prompt?: string; completion?: string };
  top_provider?: { max_completion_tokens?: number | null; context_length?: number | null };
  supported_parameters?: string[];
  reasoning?: boolean | Record<string, unknown>;
  canonical_slug?: string;
  is_open_weight?: boolean;
}

export interface OpenRouterResult {
  models: ModelOffer[];
  provider: Provider;
  totalModels: number;
}

/** Collecte les modèles OpenRouter marqués gratuits (`:free` ou pricing nul). */
export async function collectOpenRouter(ctx: Ctx): Promise<OpenRouterResult> {
  const provider = emptyProvider('openrouter', 'OpenRouter', ctx.now);
  provider.website = 'https://openrouter.ai';
  provider.base_url = 'https://openrouter.ai/api/v1';
  provider.free_tier = 'truly_free';
  provider.category = 'permanent';
  provider.signup_requirement = 'registration';
  provider.openai_compatible = true;
  provider.verified = true;
  provider.source_url = 'https://openrouter.ai/api/v1/models';
  provider.evidence_excerpt = 'Catalogue public OpenRouter /api/v1/models (pricing 0 = :free)';

  const value = await withSource(ctx, { id: 'openrouter_models', source: 'OpenRouter /api/v1/models', tier: 1, url: 'https://openrouter.ai/api/v1/models' }, async () => {
    const json = await getJson<{ data?: OrModel[] }>('https://openrouter.ai/api/v1/models', { maxBytes: 3 * 1024 * 1024, timeoutMs: 15_000 });
    const list = Array.isArray(json.data) ? json.data : [];
    const models: ModelOffer[] = [];

    for (const m of list) {
      if (!m || typeof m.id !== 'string') continue;
      const isFreeId = m.id.endsWith(':free');
      const prompt = Number(m.pricing?.prompt ?? '0');
      const completion = Number(m.pricing?.completion ?? '0');
      const isFree = isFreeId || (prompt === 0 && completion === 0);
      if (!isFree) continue;

      const prefix = m.id.split('/')[0] ?? 'unknown';
      const inputMods = m.architecture?.input_modalities ?? [];
      const outputMods = m.architecture?.output_modalities ?? ['text'];
      const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
      const tools = params.includes('tools') || params.includes('tool_choice');
      const vision = inputMods.includes('image');
      const reasoning = m.reasoning === true || typeof m.reasoning === 'object' || params.includes('reasoning') || params.includes('include_reasoning');
      const structured = params.includes('structured_outputs') || params.includes('response_format');
      const contextTokens = m.context_length ?? m.top_provider?.context_length ?? null;
      const quality = computeQualityScore({
        contextTokens,
        tools,
        reasoning,
        vision,
        structuredOutput: structured,
        freeNoCard: true,
        rateLimit: null,
        providerSlug: 'openrouter',
        hasDocumentedQuota: false,
        hasDocumentedDataPolicy: false,
      });

      models.push({
        id: m.id,
        slug: m.id.replace(/:free$/i, ''),
        name: (m.name ?? m.id).replace(/\s*\(free\)\s*$/i, '').trim(),
        provider: providerLabel(prefix),
        provider_slug: 'openrouter',
        base_url: 'https://openrouter.ai/api/v1',
        context_tokens: contextTokens,
        max_output: m.top_provider?.max_completion_tokens ?? null,
        modalities: [...new Set([...inputMods, ...outputMods])],
        tools,
        vision,
        reasoning,
        structured_output: structured,
        pricing: { prompt_per_mtok: 0, completion_per_mtok: 0, is_free: true },
        rate_limit: null,
        daily_limit: null,
        credits: null,
        verification_tier: 'verified_api',
        source_url: `https://openrouter.ai/${m.id}`,
        checked_at: ctx.now,
        evidence_excerpt: truncate(`OpenRouter: pricing.prompt=${m.pricing?.prompt ?? '0'}, pricing.completion=${m.pricing?.completion ?? '0'}, context_length=${contextTokens ?? 'n/a'}, tools=${tools}`),
        data_policy: 'unknown',
        card_requirement: 'none',
        eea_status: 'unknown',
        expires_at: null,
        quality_score: quality,
        tags: ['free', 'openrouter', ...(m.is_open_weight ? ['open_weights'] : []), ...(tools ? ['tools'] : []), ...(vision ? ['vision'] : []), ...(reasoning ? ['reasoning'] : [])],
        status: 'active',
        first_seen: ctx.now,
        last_changed: ctx.now,
      });
    }
    return { items: models.length, value: { models, total: list.length } };
  });

  if (!value) return { models: [], provider, totalModels: 0 };
  provider.model_count = value.models.length;
  provider.status = 'active';
  return { models: value.models, provider, totalModels: value.total };
}
