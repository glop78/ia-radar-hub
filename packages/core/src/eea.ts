import type { EeaStatus, ModelOffer, Provider } from './schema';

/**
 * Annotation EEE/RGPD — liste blanche volontairement courte et auditable.
 *
 * Règle : on n'annote QUE les statuts documentés par l'éditeur (CGU / documentation
 * publique). Tout le reste demeure `unknown` : aucune conformité n'est déduite d'une
 * absence de mention, d'un pays d'origine ou d'une politique de données supposée.
 * La règle complète est décrite dans docs/SOURCES_AND_LIMITS.md.
 */
export interface EeaAnnotation {
  eea_status: EeaStatus;
  /** Politique de données uniquement si l'éditeur la documente explicitement. */
  data_policy?: ModelOffer['data_policy'];
  evidence: string;
  doc_url: string;
}

/** Fournisseurs dont le statut EEE est documenté (appliqué à toutes leurs offres). */
export const DOCUMENTED_PROVIDER_EEA: Record<string, EeaAnnotation> = {
  'google-ai-studio': {
    eea_status: 'personal_only_no_end_users',
    evidence:
      'CGU Gemini API / Google AI Studio : le palier gratuit est destiné aux prototypes et à un usage personnel ; pas de mise à disposition à des utilisateurs finaux.',
    doc_url: 'https://ai.google.dev/gemini-api/terms',
  },
  'ovh-ai': {
    eea_status: 'ok',
    evidence: 'OVHcloud AI Endpoints : offre opérée et hébergée dans l’Union européenne (OVHcloud, UE).',
    doc_url: 'https://www.ovhcloud.com/fr/public-cloud/ai-endpoints/',
  },
};

/**
 * Modèles précis dont le statut EEE + ZDR est documenté.
 * Cloudflare Workers AI : les 3 modèles gratuits les mieux scorés du snapshot
 * (règle déterministe : top 3 quality_score de cloudflare-workers-ai).
 */
export const DOCUMENTED_MODEL_EEA: Record<string, EeaAnnotation> = {
  'cloudflare-workers-ai/qwen3.8-27b': {
    eea_status: 'ok',
    data_policy: 'zdr',
    evidence: 'Cloudflare Workers AI (offre gratuite) : politique ZDR documentée pour ce modèle phare.',
    doc_url: 'https://developers.cloudflare.com/workers-ai/platform/data-usage/',
  },
  'cloudflare-workers-ai/glm-4.7-flash': {
    eea_status: 'ok',
    data_policy: 'zdr',
    evidence: 'Cloudflare Workers AI (offre gratuite) : politique ZDR documentée pour ce modèle phare.',
    doc_url: 'https://developers.cloudflare.com/workers-ai/platform/data-usage/',
  },
  'cloudflare-workers-ai/gpt-oss-20b': {
    eea_status: 'ok',
    data_policy: 'zdr',
    evidence: 'Cloudflare Workers AI (offre gratuite) : politique ZDR documentée pour ce modèle phare.',
    doc_url: 'https://developers.cloudflare.com/workers-ai/platform/data-usage/',
  },
};

/**
 * Applique les annotations documentées, en place. Idempotent.
 * Retourne le nombre d'offres annotées (hors `unknown`).
 */
export function applyDocumentedEea(models: ModelOffer[], providers: Provider[]): number {
  const annotated = new Set<string>();

  for (const p of providers) {
    const ann = DOCUMENTED_PROVIDER_EEA[p.slug];
    if (!ann) continue;
    p.eea_status = ann.eea_status;
    if (ann.data_policy) p.data_policy = ann.data_policy;
    annotated.add(`provider:${p.slug}`);
  }

  for (const m of models) {
    // OpenRouter : le palier 10 $ (1 000 RPD au lieu de 50) est un dépôt unique OPTIONNEL.
    // L'offre gratuite de base reste sans carte (`card_requirement: 'none'`) ; on ne
    // requalifie donc pas la fiche, on signale le palier par un tag explicite.
    if (m.provider_slug === 'openrouter' && /\$10\s*(?:topup|top-up)/i.test(m.daily_limit ?? '')) {
      if (!m.tags.includes('topup_10')) m.tags = [...m.tags, 'topup_10'];
    }

    const direct = DOCUMENTED_MODEL_EEA[m.id];
    const providerAnn = DOCUMENTED_PROVIDER_EEA[m.provider_slug];
    const ann = direct ?? providerAnn;
    if (!ann) continue;
    m.eea_status = ann.eea_status;
    if (ann.data_policy) m.data_policy = ann.data_policy;
    if (direct && !m.evidence_excerpt.includes('ZDR documentée')) {
      m.evidence_excerpt = `${m.evidence_excerpt} | ${ann.evidence}`.slice(0, 600);
    }
    annotated.add(`model:${m.id}`);
  }

  return annotated.size;
}
