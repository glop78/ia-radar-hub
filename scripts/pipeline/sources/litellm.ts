import type { ModelOffer } from '../../../packages/core/src/schema';
import { computeQualityScore } from '../../../packages/core/src/scoring';
import { getJson, withSource, type Ctx } from '../context';

interface LitellmEntry {
  max_input_tokens?: number;
  max_output_tokens?: number;
  input_cost_per_token?: number;
  output_cost_per_token?: number;
  supports_function_calling?: boolean;
  supports_vision?: boolean;
  supports_reasoning?: boolean;
  supports_response_schema?: boolean;
  litellm_provider?: string;
}

/** Normalise un identifiant de modèle pour l'appariement LiteLLM. */
export function normalizeModelKey(id: string): string {
  const base = id.toLowerCase().replace(/:free$/i, '');
  const last = base.split('/').pop() ?? base;
  return last
    .replace(/[-_.]?(latest|preview|instruct|it|chat)$/g, '')
    .replace(/[^a-z0-9.]/g, '');
}

/**
 * Collecte LiteLLM (prix + contextes) et enrichit les offres existantes
 * par appariement de nom normalisé. Best-effort : n'ajoute aucune offre.
 * Plafond explicite 10 Mo.
 */
export async function enrichWithLiteLLM(ctx: Ctx, models: ModelOffer[]): Promise<number> {
  const url = 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
  let enriched = 0;

  await withSource(ctx, { id: 'litellm_prices', source: 'LiteLLM model_prices', tier: 1, url }, async () => {
    const doc = await getJson<Record<string, LitellmEntry>>(url, { maxBytes: 10 * 1024 * 1024, timeoutMs: 25_000 });
    const index = new Map<string, LitellmEntry>();
    for (const [key, entry] of Object.entries(doc ?? {})) {
      if (!entry || typeof entry !== 'object') continue;
      const norm = normalizeModelKey(key);
      if (!norm) continue;
      // Priorité aux entrées sans suffixe de date de provider (clés courtes d'abord).
      if (!index.has(norm)) index.set(norm, entry);
    }

    for (const m of models) {
      const norm = normalizeModelKey(m.id);
      const entry = index.get(norm) ?? index.get(normalizeModelKey(m.slug));
      if (!entry) continue;
      let touched = false;
      if ((m.context_tokens == null || m.context_tokens <= 0) && typeof entry.max_input_tokens === 'number') {
        m.context_tokens = entry.max_input_tokens;
        touched = true;
      }
      if ((m.max_output == null || m.max_output <= 0) && typeof entry.max_output_tokens === 'number') {
        m.max_output = entry.max_output_tokens;
        touched = true;
      }
      if (!m.tools && entry.supports_function_calling === true) {
        m.tools = true;
        touched = true;
      }
      if (!m.reasoning && entry.supports_reasoning === true) {
        m.reasoning = true;
        touched = true;
      }
      if (!m.vision && entry.supports_vision === true) {
        m.vision = true;
        touched = true;
      }
      if (!m.structured_output && entry.supports_response_schema === true) {
        m.structured_output = true;
        touched = true;
      }
      if (touched) {
        m.quality_score = computeQualityScore({
          contextTokens: m.context_tokens,
          tools: m.tools,
          reasoning: m.reasoning,
          vision: m.vision,
          structuredOutput: m.structured_output,
          freeNoCard: m.card_requirement === 'none',
          rateLimit: m.rate_limit ?? null,
          providerSlug: m.provider_slug,
          hasDocumentedQuota: Boolean(m.rate_limit || m.daily_limit || m.credits),
          hasDocumentedDataPolicy: m.data_policy !== 'unknown',
        });
        enriched += 1;
      }
    }
    return { items: enriched, value: null };
  });

  return enriched;
}
