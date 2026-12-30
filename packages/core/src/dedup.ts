import { cleanUrl, hashString, normalizeTitle } from './decode';

/* ------------------------------------------------------------------ */
/* Déduplication modèles                                               */
/* ------------------------------------------------------------------ */

export interface DedupableModel {
  id: string;
  slug: string;
  provider_slug: string;
  quality_score: number;
}

/**
 * Déduplique par (provider_slug + slug) puis par id canonique.
 * En cas de doublon, conserve l'entrée au meilleur score puis la plus complète.
 */
export function dedupeModels<T extends DedupableModel>(models: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const m of models) {
    const key = `${m.provider_slug}::${m.slug}`.toLowerCase();
    const prev = byKey.get(key);
    if (!prev || m.quality_score > prev.quality_score) byKey.set(key, m);
  }
  const byId = new Map<string, T>();
  for (const m of byKey.values()) {
    const key = m.id.toLowerCase();
    const prev = byId.get(key);
    if (!prev || m.quality_score > prev.quality_score) byId.set(key, m);
  }
  return [...byId.values()].sort((a, b) => b.quality_score - a.quality_score || a.id.localeCompare(b.id));
}

/* ------------------------------------------------------------------ */
/* Déduplication actualités                                            */
/* ------------------------------------------------------------------ */

export interface DedupableNews {
  id: string;
  title: string;
  url: string;
  published_at: string;
  source: string;
  score: number;
}

function canonicalKey(url: string): string {
  const cleaned = cleanUrl(url) ?? url;
  try {
    const u = new URL(cleaned);
    const path = u.pathname.replace(/\/+$/, '').toLowerCase();
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return cleaned.toLowerCase();
  }
}

function shingles(title: string): Set<string> {
  const words = normalizeTitle(title).split(' ').filter((w) => w.length > 2);
  const set = new Set<string>();
  for (let i = 0; i < words.length; i += 1) {
    set.add(words[i]!);
    if (i + 1 < words.length) set.add(`${words[i]}_${words[i + 1]}`);
  }
  return set;
}

/** Similarité de Jaccard sur les uni+bi-grammes de titres normalisés. */
export function titleSimilarity(a: string, b: string): number {
  const sa = shingles(a);
  const sb = shingles(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter += 1;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Déduplique les actualités : URL canonique identique, ou titre similaire (>= 0.72)
 * avec publication à moins de 72 h. Conserve l'élément au meilleur score.
 */
export function dedupeNews<T extends DedupableNews>(items: T[], windowHours = 72): T[] {
  const sorted = [...items].sort((a, b) => b.score - a.score || b.published_at.localeCompare(a.published_at));
  const kept: T[] = [];
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const windowMs = windowHours * 3600_000;

  for (const item of sorted) {
    const ck = canonicalKey(item.url);
    const tk = normalizeTitle(item.title);
    if (seenUrl.has(ck) || (tk && seenTitle.has(tk))) continue;

    const ts = Date.parse(item.published_at);
    const duplicate = kept.some((k) => {
      const kts = Date.parse(k.published_at);
      if (Number.isFinite(ts) && Number.isFinite(kts) && Math.abs(ts - kts) > windowMs) return false;
      return titleSimilarity(item.title, k.title) >= 0.72;
    });
    if (duplicate) continue;

    seenUrl.add(ck);
    if (tk) seenTitle.add(tk);
    kept.push(item);
  }
  return kept;
}

/** Identifiant stable pour une actualité (hash d'URL canonique). */
export function newsId(url: string, title: string): string {
  return `n_${hashString(`${canonicalKey(url)}|${normalizeTitle(title).slice(0, 80)}`)}`;
}
