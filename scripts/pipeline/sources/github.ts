import type { NewsItem } from '../../../packages/core/src/schema';
import { getText, withSource, type Ctx } from '../context';
import { parseFeed } from '../feed-parse';
import { GITHUB_REPOS, isAutomatedNoise } from '../feeds';
import { extractTags, makeNewsId, scoreNews } from './rss';

/** Plafond par dépôt : 5 Mo pour OmniRoute (atom volumineux), 1,5 Mo sinon. */
function capFor(repo: string): number {
  return repo.toLowerCase().includes('omniroute') ? 5 * 1024 * 1024 : 1_500_000;
}

/** Collecte les releases GitHub via .atom (pas de quota d'API, pas de token requis). */
export async function collectGitHubReleases(ctx: Ctx): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  const nowMs = Date.parse(ctx.now);

  const results = await Promise.all(
    GITHUB_REPOS.map(({ repo, name }) =>
      withSource(ctx, { id: `gh_${repo.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`, source: `${name} releases`, tier: 1, url: `https://github.com/${repo}/releases.atom` }, async () => {
        const res = await getText(`https://github.com/${repo}/releases.atom`, { maxBytes: capFor(repo), timeoutMs: 12_000 });
        const entries = parseFeed(res.body, name).slice(0, 5);
        const items: NewsItem[] = [];
        for (const e of entries) {
          const version = e.title.replace(new RegExp(`^${name}\\s*`, 'i'), '').trim() || 'release';
          const title = `${name} ${version}`;
          if (isAutomatedNoise(e.title) || isAutomatedNoise(title)) continue;
          const excerpt = e.excerpt.slice(0, 320);
          items.push({
            id: makeNewsId(e.url, title),
            title,
            titleOriginal: title,
            summaryOriginal: excerpt,
            summary_fr: '',
            lang: 'en',
            translationStatus: 'untranslated',
            url: e.url,
            source: `${name} (GitHub)`,
            source_kind: 'github',
            published_at: e.published_at,
            excerpt,
            tags: [...new Set(['release', 'harness', ...extractTags(`${title} ${excerpt}`)])],
            cluster_id: '',
            score: scoreNews({ published_at: e.published_at, text: `${title} ${excerpt}`, sourceKind: 'github' }, nowMs),
            verification_tier: 'verified_api',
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
