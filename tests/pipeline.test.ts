import { describe, expect, it } from 'vitest';
import { parseFeed } from '../scripts/pipeline/feed-parse';
import { cacheKey, chunkByBytes, byteLength, resetMyMemoryCounter, translateNews } from '../scripts/pipeline/translate';
import { extractTags, scoreNews } from '../scripts/pipeline/sources/rss';
import { isAutomatedNoise, matchesAiKeywords, passesGeneralistFilter } from '../scripts/pipeline/feeds';
import { normalizeModelKey } from '../scripts/pipeline/sources/litellm';
import { buildFreeModelsApi, diffModels, finalizeNews, mergeClawLabs } from '../scripts/pipeline/build-snapshot';
import type { ModelOffer, NewsItem, TranslationsCache } from '../packages/core/src/schema';

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>Test Feed</title>
  <item>
    <title>L&#8217;IA gratuite &amp; open source &amp;#8217;test&#8217;</title>
    <link>https://example.com/post?utm_source=rss&amp;utm_medium=feed&amp;id=42</link>
    <pubDate>Mon, 29 Dec 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[<p>Un <b>LLM</b> gratuit avec un quota de 20 RPM.</p><script>alert(1)</script>]]></description>
    <dc:creator>Jane</dc:creator>
  </item>
  <item>
    <title>Old post</title>
    <link>https://example.com/old</link>
    <pubDate>Mon, 01 Jan 1999 10:00:00 GMT</pubDate>
    <description>trop vieux</description>
  </item>
</channel>
</rss>`;

const ATOM_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Releases</title>
  <entry>
    <title>v1.2.3</title>
    <link rel="alternate" href="https://github.com/a/b/releases/tag/v1.2.3"/>
    <published>2026-12-28T12:00:00Z</published>
    <summary>Fixes &amp; improvements for the free tier</summary>
  </entry>
</feed>`;

describe('parseFeed', () => {
  it('parse RSS, décode les entités, nettoie les URLs et retire les tags', () => {
    const items = parseFeed(RSS_SAMPLE, 'Test Feed');
    expect(items).toHaveLength(1);
    const it = items[0]!;
    expect(it.title).toBe('L’IA gratuite & open source ’test’');
    expect(it.url).toBe('https://example.com/post?id=42');
    expect(it.excerpt).toBe('Un LLM gratuit avec un quota de 20 RPM.');
    expect(it.excerpt).not.toContain('alert');
    expect(it.published_at).toBe('2026-12-29T10:00:00.000Z');
  });

  it('parse Atom (link href, published)', () => {
    const items = parseFeed(ATOM_SAMPLE, 'Releases');
    expect(items).toHaveLength(1);
    expect(items[0]!.url).toBe('https://github.com/a/b/releases/tag/v1.2.3');
    expect(items[0]!.title).toBe('v1.2.3');
  });

  it('retourne un tableau vide sur un contenu non-XML (challenge anti-bot)', () => {
    expect(parseFeed('<!doctype html><html><body>Client Challenge</body></html>')).toEqual([]);
    expect(parseFeed('')).toEqual([]);
  });
});

describe('filtrage et scoring', () => {
  it('matchesAiKeywords filtre les flux généralistes FR', () => {
    expect(matchesAiKeywords('OpenAI dévoile un nouveau modèle gratuit', 'fr')).toBe(true);
    expect(matchesAiKeywords('Recette de tarte aux pommes', 'fr')).toBe(false);
  });

  it('frontières de mots Unicode : « généalogique », « faille », « familial » ne matchent pas IA/AI', () => {
    for (const text of [
      'Un arbre généalogique familial',
      'Une faille de sécurité dans le familial',
      'Généalogique : la faille du siècle',
      'Dubaï accueille un salon',
    ]) {
      expect(matchesAiKeywords(text, 'fr'), text).toBe(false);
      expect(matchesAiKeywords(text, 'en'), text).toBe(false);
    }
    expect(matchesAiKeywords('L’IA progresse vite', 'fr')).toBe(true);
    expect(matchesAiKeywords('AI is eating software', 'en')).toBe(true);
    expect(matchesAiKeywords('Un LLM open-weight', 'en')).toBe(true);
  });

  it('flux généralistes : 1 mot-clé fort dans le titre OU 2 mots-clés distincts', () => {
    // Un seul mot-clé faible dans le chapô -> rejeté
    expect(passesGeneralistFilter('Une nouvelle puce dévoilée', 'Elle pourrait servir à l’inférence locale', 'fr')).toBe(false);
    // Mot-clé fort dans le titre -> accepté
    expect(passesGeneralistFilter('ChatGPT arrive sur montre connectée', '', 'fr')).toBe(true);
    // Deux mots-clés distincts (titre + chapô) -> accepté
    expect(passesGeneralistFilter('Une puce pour datacenters', 'NVIDIA accélère l’inférence des modèles', 'fr')).toBe(true);
    // Bruit sans rapport -> rejeté
    expect(passesGeneralistFilter('Notre arbre généalogique familial', 'Une faille dans l’album photo', 'fr')).toBe(false);
  });

  it('exclut les exports automatisés de catalogue', () => {
    expect(isAutomatedNoise('Exportation du catalogue OmniRoute Radar (glissant)')).toBe(true);
    expect(isAutomatedNoise('OmniRoute catalog export')).toBe(true);
    expect(isAutomatedNoise('OpenCode v1.4.2')).toBe(false);
  });

  it('extractTags détecte gratuité, open source, release', () => {
    const tags = extractTags('A free open source LLM release with reasoning');
    expect(tags).toContain('free');
    expect(tags).toContain('open_source');
    expect(tags).toContain('release');
    expect(tags).toContain('reasoning');
  });

  it('scoreNews favorise la fraîcheur et la gratuité', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    const fresh = scoreNews({ published_at: '2026-12-30T08:00:00Z', text: 'free quota LLM', sourceKind: 'rss' }, now);
    const old = scoreNews({ published_at: '2026-11-01T08:00:00Z', text: 'LLM update', sourceKind: 'rss' }, now);
    expect(fresh).toBeGreaterThan(old);
    expect(fresh).toBeLessThanOrEqual(100);
  });

  it('normalizeModelKey apparie les identifiants LiteLLM', () => {
    expect(normalizeModelKey('openrouter/google/gemma-4-31b-it:free')).toBe(normalizeModelKey('google/gemma-4-31b-it'));
    expect(normalizeModelKey('deepseek/deepseek-v4.1-flash')).toBe('deepseekv4.1flash');
  });
});

describe('traduction (chunking + cache)', () => {
  it('chunkByBytes respecte la limite de 450 octets UTF-8', () => {
    const text = 'Les modèles gratuits sont utiles. '.repeat(60);
    const chunks = chunkByBytes(text, 450);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(byteLength(c)).toBeLessThanOrEqual(450);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(text.trim());
  });

  it('chunkByBytes gère les accents et un mot unique trop long', () => {
    const accented = 'é'.repeat(600);
    const chunks = chunkByBytes(accented, 450);
    for (const c of chunks) expect(byteLength(c)).toBeLessThanOrEqual(450);
    expect(chunks.join('')).toBe(accented);

    const longWord = 'a'.repeat(1000);
    const wordChunks = chunkByBytes(longWord, 450);
    for (const c of wordChunks) expect(byteLength(c)).toBeLessThanOrEqual(450);
    expect(wordChunks.join('')).toBe(longWord);
  });

  it('cacheKey est stable et dépend de l’URL et du titre', () => {
    expect(cacheKey('https://a.com/1', 'Title')).toBe(cacheKey('https://a.com/1', 'Title'));
    expect(cacheKey('https://a.com/1', 'Title')).not.toBe(cacheKey('https://a.com/1', 'Other'));
    expect(cacheKey('https://a.com/1', 'Title')).not.toBe(cacheKey('https://a.com/2', 'Title'));
  });

  it('translateNews utilise le cache et laisse intactes les actualités FR', async () => {
    resetMyMemoryCounter();
    const now = '2026-12-30T10:00:00.000Z';
    const fr: NewsItem = {
      id: 'n_fr', title: 'Actu FR', titleOriginal: 'Actu FR', summaryOriginal: 'Résumé', summary_fr: 'Résumé',
      lang: 'fr', translationStatus: 'native_fr', url: 'https://fr.example/1', source: 'ActuIA', source_kind: 'rss',
      published_at: now, excerpt: 'Résumé', tags: [], cluster_id: 'c1', score: 50, verification_tier: 'official_rss', checked_at: now,
    };
    const en: NewsItem = {
      id: 'n_en', title: 'English title', titleOriginal: 'English title', summaryOriginal: 'Summary text', summary_fr: '',
      lang: 'en', translationStatus: 'untranslated', url: 'https://en.example/1', source: 'OpenAI', source_kind: 'rss',
      published_at: now, excerpt: 'Summary text', tags: [], cluster_id: 'c2', score: 60, verification_tier: 'official_rss', checked_at: now,
    };
    const cache: TranslationsCache = {
      version: 1,
      updated_at: now,
      entries: {
        [cacheKey(en.url, en.titleOriginal)]: { fr: 'Titre français', provider: 'test', at: now },
      },
    };
    const res = await translateNews([fr, en], cache, {}, now, { offline: true });
    expect(res.items[0]!.title).toBe('Actu FR');
    expect(res.items[0]!.translationStatus).toBe('native_fr');
    expect(res.items[1]!.title).toBe('Titre français');
    expect(res.items[1]!.translationStatus).toBe('auto_fr');
    expect(res.stats.translated).toBe(1);
    expect(res.stats.providers).toEqual({});
  });
});

function model(partial: Partial<ModelOffer> & { id: string }): ModelOffer {
  const now = '2026-12-30T10:00:00.000Z';
  return {
    slug: partial.id.replace(/:free$/, ''),
    name: partial.id,
    provider: 'Test',
    provider_slug: 'openrouter',
    context_tokens: 128000,
    modalities: ['text'],
    tools: true,
    vision: false,
    reasoning: false,
    structured_output: false,
    pricing: { prompt_per_mtok: 0, completion_per_mtok: 0, is_free: true },
    verification_tier: 'verified_api',
    source_url: 'https://openrouter.ai/test',
    checked_at: now,
    evidence_excerpt: 'test',
    data_policy: 'unknown',
    card_requirement: 'none',
    eea_status: 'unknown',
    expires_at: null,
    quality_score: 50,
    tags: ['free'],
    status: 'active',
    first_seen: now,
    last_changed: now,
    ...partial,
  } as ModelOffer;
}

describe('build-snapshot', () => {
  it('mergeClawLabs enrichit sans écraser les champs OpenRouter', () => {
    const or = model({ id: 'a/b:free', quality_score: 40 });
    const claw = model({ id: 'a/b:free', quality_score: 65, rate_limit: '20 RPM', data_policy: 'no_training', verification_tier: 'community_feed' });
    const [merged] = mergeClawLabs([or], new Map([[claw.id, claw]]));
    expect(merged!.quality_score).toBe(65);
    expect(merged!.rate_limit).toBe('20 RPM');
    expect(merged!.data_policy).toBe('no_training');
    expect(merged!.verification_tier).toBe('verified_api');
  });

  it('diffModels détecte ajouts, retraits et changements de statut', () => {
    const now = '2026-12-30T10:00:00.000Z';
    const prev = [model({ id: 'keep:free' }), model({ id: 'gone:free' }), model({ id: 'degr:free' })];
    const next = [model({ id: 'keep:free' }), model({ id: 'new:free' }), model({ id: 'degr:free', status: 'dead' })];
    const { changelog, alerts } = diffModels(prev, next, now);
    expect(changelog.map((c) => c.kind).sort()).toEqual(['added', 'removed', 'status']);
    expect(alerts.some((a) => a.kind === 'outage')).toBe(true);
    expect(alerts.some((a) => a.kind === 'removed')).toBe(true);
  });

  it('finalizeNews plafonne par source et clusterise', () => {
    const now = '2026-12-30T10:00:00.000Z';
    const titles = [
      'DeepSeek publie un modele de raisonnement gratuit',
      'Mistral ouvre les poids de son nouveau modele',
      'Qwen ameliore le support des outils dans son CLI',
      'Meta annonce une licence permissive pour Llama',
      'Google etend le quota gratuit de son API',
      'Anthropic detaille ses pratiques de retention',
      'OpenAI baisse le prix de son modele leger',
      'NVIDIA optimise l inference sur cartes grand public',
      'Hugging Face heberge un nouveau jeu de donnees',
      'arXiv publie une etude sur les agents autonomes',
      'Kimi depasse le million de tokens en contexte',
      'GLM propose un endpoint compatible OpenAI',
      'Cohere retire son offre d essai payante',
      'Ernie ajoute la modalite video a son API',
      'Groq accelere la generation de code',
      'Cerebras limite son quota quotidien',
      'Together publie un guide de migration',
      'Fireworks ajuste sa tarification a la baisse',
      'Perplexity lance un mode recherche gratuite',
      'xAI ouvre son API aux developpeurs europeens',
    ];
    const items: NewsItem[] = titles.map((title, i) => ({
      id: `n${i}`, title, titleOriginal: title,
      summaryOriginal: '', summary_fr: '', lang: 'fr', translationStatus: 'native_fr',
      url: `https://s.com/${i}`, source: 'SameSource', source_kind: 'rss', published_at: now, excerpt: '',
      tags: [], cluster_id: '', score: 50 + i, verification_tier: 'official_rss', checked_at: now,
    }));
    const out = finalizeNews(items, 100, 12);
    expect(out).toHaveLength(12);
    expect(out.every((i) => i.cluster_id.startsWith('c_'))).toBe(true);
  });

  it('buildFreeModelsApi expose le format OpenAI list', () => {
    const api = buildFreeModelsApi([model({ id: 'a/b:free' })], '2026-12-30T10:00:00.000Z');
    expect(api.object).toBe('list');
    expect(api.data[0]).toMatchObject({ id: 'a/b:free', object: 'model', owned_by: 'Test' });
  });
});
