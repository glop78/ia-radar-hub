import MiniSearch from 'minisearch';
import type { NewsItem, Tip, ModelOffer } from '@/data/types';

export interface SearchDoc {
  id: string;
  type: 'model' | 'news' | 'tip';
  title: string;
  subtitle: string;
  keywords: string;
  refId: string;
}

export function buildSearchDocs(models: ModelOffer[], news: NewsItem[], tips: Tip[]): SearchDoc[] {
  const docs: SearchDoc[] = [];
  for (const m of models) {
    docs.push({
      id: `m:${m.id}`,
      type: 'model',
      title: m.name,
      subtitle: `${m.provider} · ${m.id}`,
      keywords: `${m.id} ${m.provider} ${m.provider_slug} ${m.tags.join(' ')} ${m.rate_limit ?? ''}`,
      refId: m.id,
    });
  }
  for (const n of news) {
    docs.push({
      id: `n:${n.id}`,
      type: 'news',
      title: n.title,
      subtitle: `${n.source} · ${n.translationStatus === 'native_fr' ? 'FR' : n.translationStatus === 'auto_fr' ? 'Traduit FR' : 'EN'}`,
      keywords: `${n.titleOriginal} ${n.source} ${n.tags.join(' ')} ${n.summary_fr.slice(0, 160)}`,
      refId: n.id,
    });
  }
  for (const t of tips) {
    docs.push({
      id: `t:${t.id}`,
      type: 'tip',
      title: t.title,
      subtitle: `Astuce · ${t.category} · effort ${t.effort}`,
      keywords: `${t.body} ${t.action} ${t.category}`,
      refId: t.id,
    });
  }
  return docs;
}

export function buildSearchIndex(docs: SearchDoc[]): MiniSearch<SearchDoc> {
  const index = new MiniSearch<SearchDoc>({
    idField: 'id',
    fields: ['title', 'subtitle', 'keywords'],
    storeFields: ['type', 'title', 'subtitle', 'refId'],
    searchOptions: {
      prefix: true,
      fuzzy: 0.2,
      boost: { title: 3, subtitle: 1.5 },
      combineWith: 'AND',
    },
  });
  index.addAll(docs);
  return index;
}

export interface SearchHit {
  type: SearchDoc['type'];
  title: string;
  subtitle: string;
  refId: string;
  score: number;
}

export function runSearch(index: MiniSearch<SearchDoc>, query: string, limitPerType = 6): SearchHit[] {
  const q = query.trim();
  if (q.length < 2) return [];
  let results: ReturnType<MiniSearch<SearchDoc>['search']> = [];
  try {
    results = index.search(q);
  } catch {
    return [];
  }
  const counts: Record<string, number> = {};
  const hits: SearchHit[] = [];
  for (const r of results) {
    const type = r.type as SearchDoc['type'];
    counts[type] = (counts[type] ?? 0) + 1;
    if (counts[type]! > limitPerType) continue;
    hits.push({
      type,
      title: r.title as string,
      subtitle: r.subtitle as string,
      refId: r.refId as string,
      score: r.score,
    });
    if (hits.length >= limitPerType * 3) break;
  }
  return hits;
}
