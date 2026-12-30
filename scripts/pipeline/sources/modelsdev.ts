import type { ModelOffer, Provider } from '../../../packages/core/src/schema';
import { computeQualityScore } from '../../../packages/core/src/scoring';
import { getJson, withSource, type Ctx } from '../context';
import { slugify, truncate } from './util';

interface MdModel {
  id?: string;
  name?: string;
  reasoning?: boolean;
  tool_call?: boolean;
  attachment?: boolean;
  open_weights?: boolean;
  modalities?: { input?: string[]; output?: string[] };
  limit?: { context?: number; output?: number };
  cost?: { input?: number; output?: number };
  status?: string;
}

interface MdProvider {
  id?: string;
  name?: string;
  api?: string;
  doc?: string;
  env?: string[];
  models?: Record<string, MdModel>;
}

const MAX_FREE_MODELS = 200;

/**
 * Collecte models.dev (catalogue MIT, 330 providers).
 * Seuls les modèles explicitement à coût nul (input=0 et output=0) sont retenus,
 * plafonnés à MAX_FREE_MODELS pour contenir le poids du snapshot.
 */
export async function collectModelsDev(ctx: Ctx): Promise<{ providers: Provider[]; models: ModelOffer[] }> {
  const url = 'https://models.dev/api.json';
  const providers: Provider[] = [];
  const models: ModelOffer[] = [];

  await withSource(ctx, { id: 'models_dev', source: 'models.dev api.json', tier: 1, url }, async () => {
    // Plafond explicite 12 Mo (fichier réel ~7,5 Mo).
    const doc = await getJson<Record<string, MdProvider>>(url, { maxBytes: 12 * 1024 * 1024, timeoutMs: 25_000 });
    const entries = Object.entries(doc ?? {}).sort((a, b) => a[0].localeCompare(b[0]));
    let added = 0;

    for (const [pid, prov] of entries) {
      if (!prov || typeof prov !== 'object') continue;
      const provModels = prov.models ?? {};
      const freeIds: Array<[string, MdModel]> = [];
      for (const [mid, mod] of Object.entries(provModels)) {
        if (!mod || typeof mod !== 'object') continue;
        const cost = mod.cost ?? {};
        if (cost.input === 0 && cost.output === 0) freeIds.push([mid, mod]);
      }
      if (freeIds.length === 0) continue;
      if (added >= MAX_FREE_MODELS) break;

      const slug = `md-${slugify(pid)}`;
      const base = typeof prov.api === 'string' && /^https?:\/\//i.test(prov.api) ? prov.api : null;
      const name = prov.name ?? pid;

      providers.push({
        slug,
        name,
        type: 'API',
        website: typeof prov.doc === 'string' && /^https?:\/\//i.test(prov.doc) ? prov.doc : null,
        base_url: base,
        free_tier: 'free_models',
        category: 'models.dev',
        signup_requirement: (prov.env ?? []).length > 0 ? 'registration' : 'unknown',
        openai_compatible: false,
        anonymous_key: false,
        needs: [],
        key_help_url: typeof prov.doc === 'string' && /^https?:\/\//i.test(prov.doc) ? prov.doc : null,
        rate_limit: null,
        daily_limit: null,
        credits: null,
        credits_duration: null,
        verified: false,
        model_count: freeIds.length,
        status: 'active',
        verification_tier: 'verified_api',
        source_url: 'https://models.dev/api.json',
        checked_at: ctx.now,
        evidence_excerpt: truncate(`models.dev: provider=${pid}, ${freeIds.length} modèle(s) à cost.input=0 et cost.output=0`),
        data_policy: 'unknown',
        card_requirement: 'unknown',
        eea_status: 'unknown',
        expires_at: null,
      });

      for (const [mid, mod] of freeIds) {
        if (added >= MAX_FREE_MODELS) break;
        const contextTokens = mod.limit?.context ?? null;
        const tools = mod.tool_call === true;
        const reasoning = mod.reasoning === true;
        const inputMods = mod.modalities?.input ?? ['text'];
        const vision = inputMods.includes('image');
        const quality = computeQualityScore({
          contextTokens,
          tools,
          reasoning,
          vision,
          structuredOutput: false,
          freeNoCard: false,
          rateLimit: null,
          providerSlug: slug,
          hasDocumentedQuota: false,
          hasDocumentedDataPolicy: false,
        });
        models.push({
          id: `${pid}/${mid}`,
          slug: `${pid}/${mid}`,
          name: mod.name ?? mid,
          provider: name,
          provider_slug: slug,
          base_url: base,
          context_tokens: contextTokens,
          max_output: mod.limit?.output ?? null,
          modalities: [...new Set([...inputMods, ...(mod.modalities?.output ?? ['text'])])],
          tools,
          vision,
          reasoning,
          structured_output: false,
          pricing: { prompt_per_mtok: 0, completion_per_mtok: 0, is_free: true },
          rate_limit: null,
          daily_limit: null,
          credits: null,
          verification_tier: 'verified_api',
          source_url: `https://models.dev/?provider=${encodeURIComponent(pid)}`,
          checked_at: ctx.now,
          evidence_excerpt: truncate(`models.dev: cost.input=0, cost.output=0, limit.context=${contextTokens ?? 'n/a'}, tool_call=${tools}`),
          data_policy: 'unknown',
          card_requirement: 'unknown',
          eea_status: 'unknown',
          expires_at: null,
          quality_score: quality,
          tags: ['free', 'models.dev', ...(tools ? ['tools'] : []), ...(vision ? ['vision'] : []), ...(reasoning ? ['reasoning'] : [])],
          status: mod.status === 'deprecated' ? 'degraded' : 'active',
          first_seen: ctx.now,
          last_changed: ctx.now,
        });
        added += 1;
      }
    }
    return { items: added, value: null };
  });

  return { providers, models };
}
