import type { NewsItem } from '../../../packages/core/src/schema';
import { cleanText, cleanUrl } from '../../../packages/core/src/decode';
import { getJson, withSource, type Ctx } from '../context';
import { extractTags, makeNewsId, scoreNews } from './rss';

interface AlgoliaHit {
  objectID?: string;
  title?: string | null;
  url?: string | null;
  story_url?: string | null;
  created_at?: string | null;
  points?: number | null;
  num_comments?: number | null;
  author?: string | null;
  story_text?: string | null;
}

interface AlgoliaResponse {
  hits?: AlgoliaHit[];
}

const QUERIES = ['LLM', 'open source model'];

/**
 * Collecte Hacker News via Algolia (sans clé).
 * hnrss.org étant en HTTP 502 le 2026-12-30, Algolia est la seule source HN retenue.
 */
export async function collectHackerNews(ctx: Ctx): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  const nowMs = Date.parse(ctx.now);

  const results = await Promise.all(
    QUERIES.map((q, idx) =>
      withSource(ctx, { id: `hn_algolia_${idx}`, source: `Hacker News (${q})`, tier: 1, url: 'https://hn.algolia.com/api/v1/search_by_date' }, async () => {
        const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=20&numericFilters=points%3E25`;
        const doc = await getJson<AlgoliaResponse>(url, { maxBytes: 2_000_000, timeoutMs: 12_000 });
        const hits = Array.isArray(doc.hits) ? doc.hits : [];
        const items: NewsItem[] = [];

        for (const h of hits) {
          const title = cleanText(h.title ?? '', 200);
          const link = cleanUrl(h.url ?? h.story_url ?? '');
          const published = h.created_at && !Number.isNaN(Date.parse(h.created_at)) ? new Date(h.created_at).toISOString() : null;
          if (!title || !link || !published) continue;

          const excerpt = cleanText(
            `${h.points ?? 0} points · ${h.num_comments ?? 0} commentaires${h.story_text ? ` — ${h.story_text}` : ''}`,
            240,
          );
          items.push({
            id: makeNewsId(link, title),
            title,
            titleOriginal: title,
            summaryOriginal: excerpt,
            summary_fr: '',
            lang: 'en',
            translationStatus: 'untranslated',
            url: link,
            source: 'Hacker News',
            source_kind: 'api',
            published_at: published,
            excerpt,
            tags: [...new Set(['hn', ...extractTags(title)])],
            cluster_id: '',
            score: scoreNews({ published_at: published, text: title, sourceKind: 'api' }, nowMs),
            verification_tier: 'community_feed',
            checked_at: ctx.now,
          });
        }
        return { items: items.length, value: items };
      }),
    ),
  );

  for (const batch of results) if (batch) out.push(...batch);
  return out;
}
