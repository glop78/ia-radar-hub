import type { ModelOffer, NewsItem } from '@/data/types';

const RELEASE_RE = /\b(canary|nightly|snapshot|pre-release|preview build)\b|v?\d+\.\d+\.\d+[-+]?/i;

/** Sources éditoriales (le reste = dépôts, agrégateurs, recherche). */
const EDITORIAL_BONUS: Record<string, number> = {
  'Next.ink': 16,
  Numerama: 14,
  ActuIA: 14,
  Korben: 12,
  'Simon Willison': 10,
  OpenAI: 8,
  'Google DeepMind': 8,
  'Google AI': 8,
  'Hugging Face': 8,
  'Import AI': 8,
  'AWS Machine Learning': 6,
  NVIDIA: 6,
  'MIT News — CSAIL': 6,
  'Machine Learning Mastery': 4,
  'Hacker News': -6,
  'arXiv cs.AI': -10,
};

/**
 * Sélectionne le briefing éditorial du jour : exclut les releases GitHub brutes
 * (tags `release`/`harness`, titres de version), privilégie le français natif
 * et les sources éditoriales. Retourne au plus `limit` actus réelles.
 */
export function selectBriefing(items: NewsItem[], limit = 5): NewsItem[] {
  const candidates = items.filter((n) => {
    if (n.source_kind === 'github') return false;
    if (n.tags.includes('release') || n.tags.includes('harness')) return false;
    if (RELEASE_RE.test(n.title)) return false;
    if (!n.title || n.title.length < 25) return false;
    return true;
  });
  const scored = candidates.map((n) => {
    let score = n.score;
    if (n.translationStatus === 'native_fr') score += 18;
    else if (n.translationStatus === 'auto_fr') score += 8;
    score += EDITORIAL_BONUS[n.source] ?? 0;
    if (n.tags.includes('free')) score += 4;
    if (n.tags.includes('agent') || n.tags.includes('open_source')) score += 2;
    return { n, score };
  });
  scored.sort((a, b) => b.score - a.score || b.n.published_at.localeCompare(a.n.published_at));

  // Diversité : pas plus de 2 actus d'une même source dans le briefing.
  const perSource = new Map<string, number>();
  const out: NewsItem[] = [];
  for (const { n } of scored) {
    const count = perSource.get(n.source) ?? 0;
    if (count >= 2) continue;
    perSource.set(n.source, count + 1);
    out.push(n);
    if (out.length >= limit) break;
  }
  return out;
}

export type BandId = 'permanent' | 'deposit' | 'trial' | 'unknown' | 'retired';

export interface BandMeta {
  id: BandId;
  label: string;
  note: string;
  tone: 'ok' | 'warn' | 'crit' | 'muted' | 'tech';
}

export const BANDS: BandMeta[] = [
  { id: 'permanent', label: 'Permanent sans CB', note: 'Offre gratuite documentée sans carte bancaire.', tone: 'ok' },
  { id: 'deposit', label: 'Dépôt unique', note: 'Crédits offerts après un dépôt unique (non renouvelé).', tone: 'tech' },
  { id: 'trial', label: 'Promo / Essai', note: 'Essai limité dans le temps, carte bancaire souvent requise.', tone: 'warn' },
  { id: 'unknown', label: 'Modalités non documentées', note: 'La source ne précise pas la condition de carte : à vérifier avant usage.', tone: 'muted' },
  { id: 'retired', label: 'Retiré / 402', note: 'Offre inactive, dégradée ou devenue payante.', tone: 'crit' },
];

/** Définition unique de « sans CB » : offre gratuite, non retirée, sans carte requise. */
export function isFreeNoCard(m: ModelOffer): boolean {
  return m.pricing.is_free && m.status !== 'dead' && m.card_requirement === 'none';
}

/** Sélectionne au plus `limit` modèles en gardant 1 seul modèle par fournisseur. */
export function pickTopByProvider(
  models: ModelOffer[],
  limit: number,
  cmp: (a: ModelOffer, b: ModelOffer) => number,
): ModelOffer[] {
  const sorted = [...models].sort(cmp);
  const seen = new Set<string>();
  const out: ModelOffer[] = [];
  for (const m of sorted) {
    const key = m.provider_slug || m.provider;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}

export function modelBand(m: ModelOffer): BandId {
  if (m.status === 'dead' || !m.pricing.is_free) return 'retired';
  switch (m.card_requirement) {
    case 'none':
      return 'permanent';
    case 'one_time_deposit':
      return 'deposit';
    case 'card_trial':
    case 'in_app_only':
      return 'trial';
    case 'user_pays':
      return 'retired';
    default:
      return 'unknown';
  }
}

export function bandMeta(id: BandId): BandMeta {
  return BANDS.find((b) => b.id === id) ?? BANDS[0]!;
}

/** Palier de contexte lisible pour les graphiques et filtres. */
export function contextBucket(tokens: number | null | undefined): string {
  if (!tokens || tokens <= 0) return 'Inconnu';
  if (tokens >= 1_000_000) return '≥ 1 M';
  if (tokens >= 200_000) return '200 K – 1 M';
  if (tokens >= 128_000) return '128 – 200 K';
  if (tokens >= 32_000) return '32 – 128 K';
  return '< 32 K';
}
