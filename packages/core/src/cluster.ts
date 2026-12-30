import { normalizeTitle } from './decode';
import { hashString } from './decode';

export interface ClusterableNews {
  title: string;
  url: string;
  published_at: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'you', 'are', 'was', 'were',
  'has', 'have', 'its', 'new', 'now', 'how', 'why', 'what', 'when', 'who', 'will', 'can', 'more',
  'les', 'des', 'une', 'dans', 'pour', 'avec', 'sur', 'par', 'est', 'sont', 'qui', 'que', 'aux',
  'ses', 'son', 'mais', 'plus', 'sans', 'nous', 'vous', 'ils', 'elle', 'leur', 'entre', 'vers',
]);

function tokens(text: string): string[] {
  return normalizeTitle(text)
    .split(' ')
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/** Jaccard sur les tokens (sans stopwords) — plus tolérant que les bigrammes pour le clustering. */
export function tokenJaccard(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter += 1;
  return inter / (ta.size + tb.size - inter);
}

/**
 * Assigne un `cluster_id` à chaque élément.
 * Deux éléments sont dans le même cluster si :
 *  - similarité de tokens >= 0.42, ou
 *  - même domaine + au moins 2 tokens rares partagés (>= 5 caractères).
 * Le cluster est nommé d'après son premier élément (le plus récent).
 */
export function assignClusters<T extends ClusterableNews>(items: T[]): Array<T & { cluster_id: string }> {
  const sorted = [...items].sort((a, b) => b.published_at.localeCompare(a.published_at));
  const clusters: Array<{ id: string; members: T[]; tokens: Set<string>; host: string }> = [];
  const out: Array<T & { cluster_id: string }> = [];

  const hostOf = (u: string): string => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };

  for (const item of sorted) {
    const host = hostOf(item.url);
    const itemTokens = new Set(tokens(item.title).filter((t) => t.length >= 5));
    let target = clusters.find((c) => {
      const rep = c.members[0]!;
      if (tokenJaccard(item.title, rep.title) >= 0.42) return true;
      if (c.host && c.host === host) {
        let shared = 0;
        for (const t of itemTokens) if (c.tokens.has(t)) shared += 1;
        if (shared >= 2) return true;
      }
      return false;
    });
    if (!target) {
      const id = `c_${hashString(`${normalizeTitle(item.title).slice(0, 60)}|${item.published_at.slice(0, 10)}`)}`;
      target = { id, members: [], tokens: new Set<string>(), host };
      clusters.push(target);
    }
    target.members.push(item);
    for (const t of itemTokens) target.tokens.add(t);
    out.push({ ...item, cluster_id: target.id });
  }
  return out;
}
