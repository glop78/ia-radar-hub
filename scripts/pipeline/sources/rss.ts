import type { NewsItem } from '../../../packages/core/src/schema';
import { hashString } from '../../../packages/core/src/decode';
import { HttpError, getText, withSource, type Ctx } from '../context';
import { parseFeed } from '../feed-parse';
import { isAutomatedNoise, passesGeneralistFilter, type FeedDef } from '../feeds';

const FREE_RE = /\b(free|gratuit|gratuite|gratuits|quota|rate limit|promo|gratis|no cost|zero cost)\b/i;
const OPEN_RE = /\b(open[- ]source|open[- ]weight|open weights|open model|licence libre|apache 2|mit license)\b/i;
const RELEASE_RE = /\b(release|launch|introduc|annonce|unveil|dévoile|sortie|nouveau modèle|new model|ships|disponible)\b/i;
const AGENT_RE = /\b(agent|agents|mcp|tool use|function calling|codex|claude code|opencode|cursor|harness)\b/i;
const SECURITY_RE = /\b(security|sécurité|vulnerab|jailbreak|injection|privacy|rgpd|gdpr|leak|fuite)\b/i;

export function extractTags(text: string): string[] {
  const tags = new Set<string>();
  if (FREE_RE.test(text)) tags.add('free');
  if (OPEN_RE.test(text)) tags.add('open_source');
  if (RELEASE_RE.test(text)) tags.add('release');
  if (AGENT_RE.test(text)) tags.add('agent');
  if (SECURITY_RE.test(text)) tags.add('security');
  if (/\b(benchmark|eval|leaderboard|mmlu|arena)\b/i.test(text)) tags.add('benchmark');
  if (/\b(reasoning|raisonnement|thinking|chain[- ]of[- ]thought)\b/i.test(text)) tags.add('reasoning');
  if (/\b(multimodal|vision|image|video|audio)\b/i.test(text)) tags.add('multimodal');
  if (/\b(fine[- ]?tun|training|entraînement|dataset)\b/i.test(text)) tags.add('training');
  return [...tags];
}

export function scoreNews(input: { published_at: string; text: string; sourceKind: string }, now: number): number {
  let score = 45;
  const ts = Date.parse(input.published_at);
  const ageH = Number.isFinite(ts) ? (now - ts) / 3_600_000 : 999;
  if (ageH <= 24) score += 30;
  else if (ageH <= 72) score += 20;
  else if (ageH <= 168) score += 10;
  else if (ageH <= 720) score += 4;
  if (FREE_RE.test(input.text)) score += 15;
  if (OPEN_RE.test(input.text)) score += 8;
  if (RELEASE_RE.test(input.text)) score += 6;
  if (input.sourceKind === 'github') score += 4;
  return Math.max(0, Math.min(100, score));
}

export function makeNewsId(url: string, title: string): string {
  return `n_${hashString(`${url}|${title.slice(0, 80)}`)}`;
}

interface CollectOptions {
  kind: 'rss' | 'youtube' | 'github';
  tier: 1 | 2 | 3;
  maxPerFeed?: number;
  maxBytes?: number;
}

/** Collecte un lot de flux (RSS/Atom/YouTube) et retourne des actualités normalisées. */
export async function collectFeeds(ctx: Ctx, defs: FeedDef[], opts: CollectOptions): Promise<NewsItem[]> {
  const out: NewsItem[] = [];
  const nowMs = Date.parse(ctx.now);
  const maxPerFeed = opts.maxPerFeed ?? 20;
  const maxBytes = opts.maxBytes ?? 2_500_000;

  const results = await Promise.all(
    defs.map((def) =>
      withSource(ctx, { id: def.id, source: def.name, tier: opts.tier, url: def.url }, async () => {
        if (def.disabled) throw new HttpError(`Désactivée — ${def.disabled}`, null);
        const res = await getText(def.url, { maxBytes, timeoutMs: 12_000, headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
        const raw = parseFeed(res.body, def.name);
        if (raw.length === 0) {
          throw new HttpError('Aucun élément exploitable (flux vide, non-XML ou challenge anti-bot)', res.status);
        }
        const items: NewsItem[] = [];

        for (const r of raw) {
          if (items.length >= maxPerFeed) break;
          const haystack = `${r.title} ${r.excerpt}`;
          if (isAutomatedNoise(r.title)) continue;
          if (!def.aiNative && !passesGeneralistFilter(r.title, r.excerpt, def.lang)) continue;

          const excerpt = r.excerpt.slice(0, 320);
          const isFr = def.lang === 'fr';
          items.push({
            id: makeNewsId(r.url, r.title),
            title: r.title,
            titleOriginal: r.title,
            summaryOriginal: excerpt,
            summary_fr: isFr ? excerpt : '',
            lang: def.lang,
            translationStatus: isFr ? 'native_fr' : 'untranslated',
            url: r.url,
            source: def.name,
            source_kind: opts.kind,
            published_at: r.published_at,
            excerpt,
            tags: [...new Set([...extractTags(haystack), ...(isFr ? ['fr'] : []), ...(opts.kind === 'youtube' ? ['video'] : [])])],
            cluster_id: '',
            score: scoreNews({ published_at: r.published_at, text: haystack, sourceKind: opts.kind }, nowMs),
            verification_tier: opts.kind === 'github' ? 'verified_api' : 'official_rss',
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
