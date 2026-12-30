/**
 * Scoring de qualité heuristique (0–100), déterministe et documenté.
 * Aucune métrique inventée : chaque point est justifié par un attribut vérifiable de la source.
 */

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
  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;
}

/** Étiquette lisible dérivée du score (utilisée par l'UI). */
export function qualityTier(score: number): 'S' | 'A' | 'B' | 'C' {
  if (score >= 75) return 'S';
  if (score >= 60) return 'A';
  if (score >= 40) return 'B';
  return 'C';
}
