import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AlertsFileSchema,
  ChangelogFileSchema,
  HealthFileSchema,
  MetaFileSchema,
  ModelsFileSchema,
  NewsFileSchema,
  ProvidersFileSchema,
  TipsFileSchema,
  TranslationsCacheSchema,
  type ModelOffer,
  type NewsItem,
  type Provider,
  type TranslationsCache,
} from '../../packages/core/src/schema';
import { dedupeModels } from '../../packages/core/src/dedup';
import { applyDocumentedEea } from '../../packages/core/src/eea';
import { createCtx } from './context';
import { loadEnv } from './env';
import { EN_FEEDS, FR_FEEDS, YOUTUBE_FEEDS } from './feeds';
import { collectOpenRouter } from './sources/openrouter';
import { collectClawLabs } from './sources/clawlabs';
import { collectFreeLLM } from './sources/freellm';
import { collectModelsDev } from './sources/modelsdev';
import { enrichWithLiteLLM } from './sources/litellm';
import { collectGitHubReleases } from './sources/github';
import { collectFeeds } from './sources/rss';
import { collectHackerNews } from './sources/hn';
import { translateNews } from './translate';
import { TIPS } from './tips';
import {
  buildFreeModelsApi,
  buildHealth,
  buildMeta,
  buildTimeAlerts,
  diffModels,
  finalizeNews,
  mergeClawLabs,
} from './build-snapshot';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA_DIR = resolve(ROOT, 'public', 'data');

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

async function writeJson(file: string, data: unknown): Promise<number> {
  const body = `${JSON.stringify(data, null, 2)}\n`;
  await writeFile(file, body, 'utf8');
  return Buffer.byteLength(body, 'utf8');
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const skipTranslate = args.has('--no-translate');
  const env = loadEnv(ROOT);
  const ctx = createCtx();
  const now = ctx.now;
  const t0 = Date.now();

  await mkdir(DATA_DIR, { recursive: true });

  // ---------- Collecte parallèle (Tier 1 + Tier 2) ----------
  const [or, claw, fl, md, gh, newsEn, newsFr, newsYt, newsHn] = await Promise.all([
    collectOpenRouter(ctx),
    collectClawLabs(ctx),
    collectFreeLLM(ctx),
    collectModelsDev(ctx),
    collectGitHubReleases(ctx),
    collectFeeds(ctx, EN_FEEDS, { kind: 'rss', tier: 2, maxPerFeed: 18 }),
    collectFeeds(ctx, FR_FEEDS, { kind: 'rss', tier: 2, maxPerFeed: 18 }),
    collectFeeds(ctx, YOUTUBE_FEEDS, { kind: 'youtube', tier: 2, maxPerFeed: 10 }),
    collectHackerNews(ctx),
  ]);

  // ---------- Fusion des modèles ----------
  const orMerged = mergeClawLabs(or.models, claw.byId);
  const allModels: ModelOffer[] = dedupeModels([...orMerged, ...fl.models, ...md.models]);
  await enrichWithLiteLLM(ctx, allModels);

  const providers: Provider[] = [or.provider, ...fl.providers, ...md.providers].filter(
    (p, i, arr) => arr.findIndex((x) => x.slug === p.slug) === i,
  );

  // Annotation EEE/RGPD : uniquement les statuts documentés par l'éditeur (liste blanche).
  applyDocumentedEea(allModels, providers);

  // Conserve first_seen des modèles déjà connus
  const prevModelsFile = await readJson<{ models?: ModelOffer[] }>(resolve(DATA_DIR, 'models.json'));
  const prevModels = prevModelsFile?.models ?? [];
  const prevById = new Map(prevModels.map((m) => [m.id, m]));
  for (const m of allModels) {
    const prev = prevById.get(m.id);
    if (prev) {
      m.first_seen = prev.first_seen;
      if (prev.quality_score !== m.quality_score || prev.status !== m.status) m.last_changed = now;
      else m.last_changed = prev.last_changed;
    }
  }

  // ---------- Actualités ----------
  const rawNews: NewsItem[] = [...newsEn, ...newsFr, ...newsYt, ...gh, ...newsHn];
  const news = finalizeNews(rawNews);

  // ---------- Traduction FR (nouveaux articles EN uniquement) ----------
  const cacheFile = resolve(DATA_DIR, 'translations-cache.json');
  const prevCacheRaw = await readJson<unknown>(cacheFile);
  const parsedCache = TranslationsCacheSchema.safeParse(prevCacheRaw);
  const cache: TranslationsCache = parsedCache.success
    ? parsedCache.data
    : { version: 1, updated_at: now, entries: {} };

  let translatedNews = news;
  let nextCache: TranslationsCache = cache;
  let translationStats = { translated: 0, untranslated: 0, cacheSize: Object.keys(cache.entries).length };

  if (!skipTranslate) {
    const res = await translateNews(news, cache, env, now);
    translatedNews = res.items;
    nextCache = res.cache;
    translationStats = {
      translated: res.stats.translated,
      untranslated: res.stats.untranslated,
      cacheSize: res.stats.cacheSize,
    };
    // Cohérence des compteurs : recalcul direct depuis les éléments finaux.
    const en = translatedNews.filter((n) => n.lang === 'en');
    const autoFr = en.filter((n) => n.translationStatus === 'auto_fr').length;
    const nativeFr = translatedNews.filter((n) => n.translationStatus === 'native_fr').length;
    if (autoFr !== translationStats.translated || en.length - autoFr !== translationStats.untranslated || autoFr + en.length - autoFr + nativeFr !== translatedNews.length) {
      throw new Error(`Incohérence compteurs news : total=${translatedNews.length}, fr=${nativeFr}, auto_fr=${autoFr}, untranslated=${en.length - autoFr}`);
    }
    console.log(`[translate] ${JSON.stringify(res.stats)}`);
  }

  // ---------- Diff + alertes ----------
  const { changelog, alerts: diffAlerts } = diffModels(prevModels, allModels, now);
  const alerts = [...buildTimeAlerts(allModels, providers, now), ...diffAlerts].slice(0, 200);
  const health = buildHealth(ctx.runs, now);

  // ---------- Validation Zod avant écriture ----------
  const modelsFile = ModelsFileSchema.parse({ generated_at: now, count: allModels.length, models: allModels });
  const providersFile = ProvidersFileSchema.parse({ generated_at: now, count: providers.length, providers });
  const newsFile = NewsFileSchema.parse({ generated_at: now, count: translatedNews.length, items: translatedNews });
  const changelogFile = ChangelogFileSchema.parse({ generated_at: now, entries: changelog.slice(0, 300) });
  const alertsFile = AlertsFileSchema.parse({ generated_at: now, alerts });
  const healthFile = HealthFileSchema.parse(health);
  const tipsFile = TipsFileSchema.parse({ generated_at: now, tips: TIPS });
  const cacheOut = TranslationsCacheSchema.parse(nextCache);
  const metaFile = MetaFileSchema.parse(
    buildMeta({
      now,
      models: allModels,
      providers,
      news: translatedNews,
      alerts,
      changelog,
      runs: ctx.runs,
      tips: TIPS.length,
      translations: {
        translated: translationStats.translated,
        untranslated: translationStats.untranslated,
        cache_size: translationStats.cacheSize,
      },
    }),
  );

  // ---------- Écriture ----------
  const sizes: Record<string, number> = {};
  sizes['models.json'] = await writeJson(resolve(DATA_DIR, 'models.json'), modelsFile);
  sizes['providers.json'] = await writeJson(resolve(DATA_DIR, 'providers.json'), providersFile);
  sizes['news.json'] = await writeJson(resolve(DATA_DIR, 'news.json'), newsFile);
  sizes['changelog.json'] = await writeJson(resolve(DATA_DIR, 'changelog.json'), changelogFile);
  sizes['alerts.json'] = await writeJson(resolve(DATA_DIR, 'alerts.json'), alertsFile);
  sizes['health.json'] = await writeJson(resolve(DATA_DIR, 'health.json'), healthFile);
  sizes['tips.json'] = await writeJson(resolve(DATA_DIR, 'tips.json'), tipsFile);
  sizes['translations-cache.json'] = await writeJson(cacheFile, cacheOut);
  sizes['meta.json'] = await writeJson(resolve(DATA_DIR, 'meta.json'), metaFile);
  sizes['free-models.json'] = await writeJson(resolve(DATA_DIR, 'free-models.json'), buildFreeModelsApi(allModels, now));

  const totalKb = Object.values(sizes).reduce((a, b) => a + b, 0) / 1024;
  console.log(
    `[pipeline] OK en ${((Date.now() - t0) / 1000).toFixed(1)}s — ${allModels.length} modèles, ${providers.length} providers, ${translatedNews.length} actus, ${alerts.length} alertes, ${changelog.length} changements, sources ${health.summary.ok}/${health.summary.total} (${totalKb.toFixed(0)} Ko)`,
  );
  for (const r of ctx.runs.filter((r) => !r.ok)) {
    console.log(`[pipeline] ÉCHEC ${r.source} : ${r.error ?? 'inconnu'}`);
  }
  console.log(`[pipeline] fichiers : ${Object.entries(sizes).map(([k, v]) => `${k}=${(v / 1024).toFixed(0)}Ko`).join(', ')}`);
}

main().catch((err) => {
  console.error('[pipeline] ERREUR FATALE', err);
  process.exit(1);
});
