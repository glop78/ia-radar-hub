import { describe, expect, it, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildHash, parseHash } from '../src/lib/router';
import { buildOpml, escapeXml } from '../src/lib/opml';
import {
  buildAgentsMd,
  buildLiteLlmConfig,
  buildMemoryBank,
  buildRouterJson,
  candidateModels,
  defaultGeneratorOptions,
} from '../src/lib/generator';
import { exportPrefs, parseImportedPrefs } from '../src/lib/prefs';
import { selectBriefing, modelBand, contextBucket, isFreeNoCard, pickTopByProvider } from '../src/lib/brief';
import { matchesPreset } from '../src/lib/presets';
import { filterNews, loadDataset } from '../src/data/client';
import { parseLimits, readingMinutes, relativeTime } from '../src/lib/format';
import { buildSearchDocs, buildSearchIndex, runSearch } from '../src/lib/search';
import type { ModelOffer, NewsItem, Tip } from '../src/data/types';

const modelsFile = JSON.parse(readFileSync('public/data/models.json', 'utf8')) as { models: ModelOffer[] };
const newsFile = JSON.parse(readFileSync('public/data/news.json', 'utf8')) as { items: NewsItem[] };
const tipsFile = JSON.parse(readFileSync('public/data/tips.json', 'utf8')) as { tips: Tip[] };
const models = modelsFile.models;
const news = newsFile.items;
const tips = tipsFile.tips;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('routeur par hash et filtres URL', () => {
  it('parse les routes connues et les paramètres', () => {
    const r = parseHash('#/gratuits?tools=1&no_card=1&min_ctx=128000');
    expect(r.page).toBe('gratuits');
    expect(r.params.get('tools')).toBe('1');
    expect(r.params.get('min_ctx')).toBe('128000');
  });

  it('retombe sur la vue d’ensemble pour une route inconnue', () => {
    expect(parseHash('#/inconnu').page).toBe('overview');
    expect(parseHash('').page).toBe('overview');
    expect(parseHash('#/actus/').page).toBe('actus');
  });

  it('construit un hash propre en ignorant les valeurs vides', () => {
    expect(buildHash('actus', { lang: 'fr', q: undefined, source: '' })).toBe('#/actus?lang=fr');
    expect(buildHash('overview')).toBe('#/');
  });

  it('aller-retour parseHash(buildHash) stable', () => {
    const h = buildHash('gratuits', { view: 'table', band: 'permanent', sort: 'context' });
    const r = parseHash(h);
    expect(r.page).toBe('gratuits');
    expect(r.params.get('band')).toBe('permanent');
    expect(r.params.get('sort')).toBe('context');
  });
});

describe('export OPML 2.0', () => {
  it('échappe strictement les caractères XML', () => {
    expect(escapeXml(`<script>&"'`)).toBe('&lt;script&gt;&amp;&quot;&apos;');
  });

  it('produit un OPML valide avec les titres échappés', () => {
    const items: NewsItem[] = [
      { ...news[0]!, id: 'x1', title: `IA <gratuite> & "open" 'source'`, url: 'https://example.com/a?x=1&y=2', source: 'Test & Co' },
      { ...news[0]!, id: 'x2', title: 'Deuxième actu', url: 'https://example.com/b', source: 'Test & Co' },
    ];
    const xml = buildOpml(items, 'Titre <test>');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<opml version="2.0">');
    expect(xml).toContain('Titre &lt;test&gt;');
    expect(xml).toContain('Test &amp; Co');
    expect(xml).toContain('htmlUrl="https://example.com/a?x=1&amp;y=2"');
    expect(xml).not.toContain('<gratuite>');
    expect(xml).not.toContain('"open"');
    expect(xml.match(/type="link"/g)?.length).toBe(2);
    expect(xml).toContain('</opml>');
  });

  it('exporte un OPML réel sur les actus du snapshot', () => {
    const xml = buildOpml(news.slice(0, 20));
    expect(xml.length).toBeGreaterThan(500);
    expect(xml).not.toMatch(/<script/i);
    expect((xml.match(/<outline type="link"/g) ?? []).length).toBe(20);
  });
});

describe('diversité et définitions partagées', () => {
  it('pickTopByProvider limite à 1 modèle par fournisseur', () => {
    const tools = models.filter((m) => m.status === 'active' && m.pricing.is_free && m.card_requirement === 'none' && m.tools);
    const top = pickTopByProvider(tools, 3, (a, b) => b.quality_score - a.quality_score);
    expect(top).toHaveLength(3);
    expect(new Set(top.map((m) => m.provider_slug)).size).toBe(3);
  });

  it('« sans CB » est défini une seule fois : 540 offres (537 actives + 3 dégradées)', () => {
    const noCard = models.filter(isFreeNoCard);
    expect(noCard).toHaveLength(540);
    expect(noCard.filter((m) => m.status === 'active')).toHaveLength(537);
  });

  it('préréglages : directs sans proxy, ZDR et 1M contexte renvoient des résultats cohérents', () => {
    const direct = models.filter((m) => matchesPreset(m, 'direct'));
    expect(direct.length).toBeGreaterThan(0);
    expect(direct.every((m) => m.card_requirement === 'none' && m.pricing.is_free)).toBe(true);
    const reliable = models.filter((m) => matchesPreset(m, 'reliable'));
    expect(reliable.length).toBeGreaterThan(0);
    expect(reliable.every((m) => Boolean(m.rate_limit || m.daily_limit || m.credits))).toBe(true);
    const long = models.filter((m) => matchesPreset(m, 'long'));
    expect(long.length).toBeGreaterThan(0);
    expect(long.every((m) => (m.context_tokens ?? 0) >= 1_000_000)).toBe(true);
    expect(models.filter((m) => matchesPreset(m, 'zdr')).every((m) => ['zdr', 'no_training'].includes(m.data_policy))).toBe(true);
  });
});

describe('générateur de configuration', () => {
  const opts = defaultGeneratorOptions(models);
  const selected = models.filter((m) => [opts.primaryId, ...opts.fallbackIds].includes(m.id));

  it('sélectionne par défaut des modèles actifs sans CB avec outils', () => {
    expect(selected.length).toBeGreaterThan(0);
    for (const m of selected) {
      expect(m.status).toBe('active');
      expect(m.card_requirement).toBe('none');
      expect(m.tools).toBe(true);
    }
  });

  it('la cascade par défaut garde 1 modèle maximum par fournisseur', () => {
    const selectedProviders = selected.map((m) => m.provider_slug || m.provider);
    expect(new Set(selectedProviders).size).toBe(selectedProviders.length);
    expect(opts.fallbackIds.length).toBeLessThanOrEqual(2);
  });

  it('candidateModels respecte ZDR et contexte minimum', () => {
    const zdr = candidateModels(models, { includeZdrOnly: true, minContext: 128_000 });
    expect(zdr.length).toBeGreaterThan(0);
    for (const m of zdr) {
      expect(['zdr', 'no_training']).toContain(m.data_policy);
      expect(m.context_tokens ?? 0).toBeGreaterThanOrEqual(128_000);
    }
  });

  it('litellm_config.yaml contient la cascade, les clés en env et les garde-fous 1214', () => {
    const yaml = buildLiteLlmConfig(models, opts);
    expect(yaml).toContain('model_list:');
    expect(yaml).toContain(opts.primaryId);
    expect(yaml).toContain('os.environ/');
    expect(yaml).not.toMatch(/sk-[A-Za-z0-9]{16,}/);
    expect(yaml).toContain('reasoning_content');
    expect(yaml).toContain('01:00–04:00');
    expect(yaml).toContain('ollama-local');
    expect(yaml).toContain('fallbacks:');
  });

  it('router.json est un JSON valide, ordonné et sans secret', () => {
    const parsed = JSON.parse(buildRouterJson(models, opts)) as {
      strategy: string;
      models: Array<{ priority: number; id: string; api_key_env: string }>;
    };
    expect(parsed.strategy).toBe('priority-fallback');
    expect(parsed.models[0]!.priority).toBe(1);
    expect(parsed.models[0]!.id).toBe(opts.primaryId);
    expect(parsed.models.every((m) => m.api_key_env.endsWith('_API_KEY'))).toBe(true);
  });

  it('AGENTS.md reste sous 100 lignes et memory-bank contient 3 fichiers', () => {
    const md = buildAgentsMd(models, opts);
    const lines = md.split('\n').length;
    expect(lines).toBeLessThan(100);
    expect(md).toContain('## Invariants');
    expect(md).toContain('0 € strict');
    const bank = buildMemoryBank(models, opts);
    expect(Object.keys(bank)).toEqual([
      'memory-bank/projectbrief.md',
      'memory-bank/activeContext.md',
      'memory-bank/systemPatterns.md',
    ]);
  });
});

describe('préférences — validation Zod import/export', () => {
  it('exporte un JSON relisible et revalidable', () => {
    const raw = exportPrefs();
    const res = parseImportedPrefs(raw);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.prefs.version).toBe(1);
  });

  it('refuse un JSON illisible ou un schéma invalide', () => {
    expect(parseImportedPrefs('{oops').ok).toBe(false);
    const badTheme = parseImportedPrefs(JSON.stringify({ version: 1, theme: 'neon' }));
    expect(badTheme.ok).toBe(false);
    const badVersion = parseImportedPrefs(JSON.stringify({ version: 2 }));
    expect(badVersion.ok).toBe(false);
    const tooMany = parseImportedPrefs(
      JSON.stringify({ version: 1, compare: ['a', 'b', 'c', 'd', 'e'] }),
    );
    expect(tooMany.ok).toBe(false);
  });

  it('accepte un import partiel en complétant les valeurs par défaut', () => {
    const res = parseImportedPrefs(JSON.stringify({ version: 1, theme: 'light', favorites: ['x'] }));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.prefs.theme).toBe('light');
      expect(res.prefs.favorites).toEqual(['x']);
      expect(res.prefs.compare).toEqual([]);
    }
  });
});

describe('briefing et catégorisation des offres', () => {
  it('sélectionne 5 actus éditoriales sans release GitHub', () => {
    const brief = selectBriefing(news, 5);
    expect(brief).toHaveLength(5);
    for (const n of brief) {
      expect(n.source_kind).not.toBe('github');
      expect(n.tags).not.toContain('release');
      expect(n.tags).not.toContain('harness');
    }
    // Le briefing doit être majoritairement francophone quand le snapshot le permet.
    expect(brief.filter((n) => n.translationStatus === 'native_fr' || n.translationStatus === 'auto_fr').length).toBeGreaterThanOrEqual(3);
  });

  it('ne dépasse pas 2 actus par source dans le briefing', () => {
    const brief = selectBriefing(news, 5);
    const counts = new Map<string, number>();
    for (const n of brief) counts.set(n.source, (counts.get(n.source) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it('classe les offres par bande de condition de carte', () => {
    const none = models.find((m) => m.card_requirement === 'none' && m.status === 'active')!;
    expect(modelBand(none)).toBe('permanent');
    const trial = models.find((m) => m.card_requirement === 'card_trial' && m.status === 'active')!;
    expect(modelBand(trial)).toBe('trial');
    const dead = { ...none, status: 'dead' as const };
    expect(modelBand(dead)).toBe('retired');
    expect(contextBucket(1_000_000)).toBe('≥ 1 M');
    expect(contextBucket(null)).toBe('Inconnu');
  });
});

describe('filtres d’actualités et formatage', () => {
  it('filtre par langue, source et requête', () => {
    const fr = filterNews(news, { lang: 'fr' });
    expect(fr.length).toBeGreaterThan(0);
    expect(fr.every((n) => n.translationStatus === 'native_fr')).toBe(true);
    const auto = filterNews(news, { lang: 'auto_fr' });
    expect(auto.every((n) => n.translationStatus === 'auto_fr')).toBe(true);
    const source = news[0]!.source;
    const bySource = filterNews(news, { source });
    expect(bySource.every((n) => n.source === source)).toBe(true);
    const q = filterNews(news, { q: 'llm' });
    expect(q.length).toBeLessThanOrEqual(news.length);
  });

  it('parse les limites publiées sans rien inventer', () => {
    const lim = parseLimits('20 RPM · 50 RPD', null);
    expect(lim.rpm).toBe('20 RPM');
    expect(lim.rpd).toBe('50 RPD');
    expect(lim.tpm).toBeNull();
    expect(parseLimits(null, null).raw).toEqual([]);
  });

  it('formate les dates relatives et le temps de lecture', () => {
    const now = Date.parse('2026-12-30T12:00:00Z');
    expect(relativeTime('2026-12-30T11:30:00Z', now)).toBe('il y a 30 mins');
    expect(relativeTime('2026-12-30T14:00:00Z', now)).toBe('dans 2 hs');
    expect(relativeTime(null, now)).toBe('—');
    expect(readingMinutes('mot '.repeat(400))).toBe(2);
    expect(readingMinutes('')).toBe(1);
  });
});

describe('recherche MiniSearch', () => {
  const index = buildSearchIndex(buildSearchDocs(models, news, tips));

  it('retrouve un modèle, une actu et une astuce', () => {
    const modelHits = runSearch(index, 'gemma', 5);
    expect(modelHits.some((h) => h.type === 'model')).toBe(true);
    const tipHits = runSearch(index, 'AGENTS.md', 5);
    expect(tipHits.some((h) => h.type === 'tip')).toBe(true);
    const newsHits = runSearch(index, 'LLM', 5);
    expect(newsHits.some((h) => h.type === 'news')).toBe(true);
  });

  it('renvoie un tableau vide sous 2 caractères', () => {
    expect(runSearch(index, 'a', 5)).toEqual([]);
  });
});

describe('fallback statique (mode GitHub Pages / preview)', () => {
  it('charge ./data/*.json quand l’API est indisponible', async () => {
    const files: Record<string, string> = {
      'meta.json': readFileSync('public/data/meta.json', 'utf8'),
      'models.json': readFileSync('public/data/models.json', 'utf8'),
      'providers.json': readFileSync('public/data/providers.json', 'utf8'),
      'news.json': readFileSync('public/data/news.json', 'utf8'),
      'tips.json': readFileSync('public/data/tips.json', 'utf8'),
      'alerts.json': readFileSync('public/data/alerts.json', 'utf8'),
      'changelog.json': readFileSync('public/data/changelog.json', 'utf8'),
      'health.json': readFileSync('public/data/health.json', 'utf8'),
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/health')) return new Response('nope', { status: 503 });
      const name = url.split('/').pop() ?? '';
      if (name in files) return new Response(files[name], { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await loadDataset();
    expect(res.mode).toBe('static');
    expect(res.dataset.models.length).toBeGreaterThan(0);
    expect(res.dataset.providers.length).toBeGreaterThan(0);
    expect(res.dataset.news.length).toBeGreaterThan(0);
    expect(res.dataset.alerts.length).toBeGreaterThan(0);
    expect(res.dataset.tips.length).toBeGreaterThan(0);
    expect(res.dataset.meta.ok_count).toBeGreaterThan(0);
    expect(res.warnings).toEqual([]);
  });
});
