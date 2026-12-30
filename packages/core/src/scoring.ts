/**
 * Scoring de qualité heuristique (0–100), déterministe et documenté.
 * Aucune métrique inventée : chaque point est justifié par un attribut vérifiable de la source.
 */

/**
 * Fournisseurs officiels / directs de confiance : ils opèrent leur propre offre,
 * documentent un quota et/ou une politique de données, contrairement aux proxys
 * qui revendent des modèles sans métadonnées (« Données : inconnu / Quota : — »).
 */
export const TRUSTED_PROVIDER_SLUGS: ReadonlySet<string> = new Set([
  'openrouter',
  'nvidia-nim',
  'google-ai-studio',
  'cloudflare-workers-ai',
  'ovh-ai',
  'cerebras',
  'groq-cloud',
  'scaleway',
]);

export function isTrustedProvider(slug: string | null | undefined): boolean {
  return Boolean(slug && TRUSTED_PROVIDER_SLUGS.has(slug));
}

export interface QualityInput {
  contextTokens: number | null;
  tools: boolean;
  reasoning: boolean;
  vision: boolean;
  structuredOutput: boolean;
  /** Score benchmark externe normalisé 0–100 (ClawLabsAI / Epoch / arena), optionnel. */
  benchmark?: number | null;
  /** Modèle explicitement gratuit sans carte bancaire. */
  freeNoCard: boolean;
  /** Limite connue (ex: "20 RPM") — pénalité si très restrictive. */
  rateLimit?: string | null;
  /** Fournisseur (slug) pour le bonus direct/officiel et la pénalité proxy. */
  providerSlug?: string | null;
  /** Un quota est documenté (rate_limit, daily_limit ou credits renseignés). */
  hasDocumentedQuota?: boolean;
  /** La politique de données est documentée (zdr / no_training / may_train). */
  hasDocumentedDataPolicy?: boolean;
}

function contextPoints(ctx: number | null): number {
  if (!ctx || ctx <= 0) return 0;
  if (ctx >= 1_000_000) return 22;
  if (ctx >= 400_000) return 20;
  if (ctx >= 200_000) return 18;
  if (ctx >= 128_000) return 15;
  if (ctx >= 64_000) return 11;
  if (ctx >= 32_000) return 8;
  if (ctx >= 16_000) return 5;
  return 3;
}

function ratePenalty(rateLimit?: string | null): number {
  if (!rateLimit) return 0;
  const rpm = /(\d+)\s*RPM/i.exec(rateLimit);
  if (rpm) {
    const n = Number(rpm[1]);
    if (n <= 5) return -8;
    if (n <= 10) return -5;
    if (n <= 20) return -2;
  }
  if (/per day|RPD|\/\s*jour/i.test(rateLimit) && /\b(10|20|25|50)\b/.test(rateLimit)) return -4;
  return 0;
}

export function computeQualityScore(input: QualityInput): number {
  let score = 0;
  score += contextPoints(input.contextTokens);
  if (input.tools) score += 14;
  if (input.reasoning) score += 12;
  if (input.vision) score += 8;
  if (input.structuredOutput) score += 6;
  if (input.freeNoCard) score += 12;
  if (typeof input.benchmark === 'number' && Number.isFinite(input.benchmark)) {
    score += Math.max(0, Math.min(26, input.benchmark * 0.26));
  }
  score += ratePenalty(input.rateLimit);

  // Confiance fournisseur : les directs/officiels documentés passent devant les proxys opaques.
  const trusted = isTrustedProvider(input.providerSlug);
  if (trusted) score += 8;
  if (input.hasDocumentedQuota) score += 3;
  if (input.hasDocumentedDataPolicy) score += 4;
  if (input.providerSlug && !trusted && !input.hasDocumentedQuota && !input.hasDocumentedDataPolicy) {
    score -= 5;
  }

  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;
}

/** Étiquette lisible dérivée du score (utilisée par l'UI). */
export function qualityTier(score: number): 'S' | 'A' | 'B' | 'C' {
  if (score >= 75) return 'S';
  if (score >= 60) return 'A';
  if (score >= 40) return 'B';
  return 'C';
}
