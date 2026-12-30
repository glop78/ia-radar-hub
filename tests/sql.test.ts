import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import worker from '../cloudflare/src/worker';
import type { Env } from '../cloudflare/src/types';
import { createD1 } from './helpers/d1-sqlite';
import { AlertsFileSchema, ChangelogFileSchema, TipsFileSchema } from '../packages/core/src/schema';

const ROOT = resolve(__dirname, '..');
const DATA = resolve(ROOT, 'public', 'data');
const MIGRATION = readFileSync(resolve(ROOT, 'cloudflare', 'migrations', '0001_init.sql'), 'utf8');

function readData<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(DATA, name), 'utf8')) as T;
}

const TOKEN = 'test-token-0123456789';
let sqlite: DatabaseSync;
let env: Env;

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: createD1(sqlite),
    RADAR_INGEST_TOKEN: TOKEN,
    ALLOWED_ORIGINS: 'https://app.example',
    RADAR_VERSION: '0.3.0',
    IMG_ALLOWED_HOSTS: 'images.example.com',
    ...overrides,
  } as Env;
}

async function call(path: string, init: RequestInit = {}, e: Env = env): Promise<Response> {
  return worker.fetch(new Request(`https://radar.example${path}`, init), e, {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as never);
}

beforeAll(async () => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION);
  env = makeEnv();
});

describe('SQL réel : migration 0001_init.sql + données réelles', () => {
  it('charge la migration sans erreur (tables, index, FTS5, triggers)', () => {
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') ORDER BY name")
      .all() as Array<{ name: string }>;
    const names = tables.map((t) => t.name);
    for (const expected of ['models', 'providers', 'news', 'changelog', 'alerts', 'tips', 'health', 'meta', 'user_state', 'models_fts', 'news_fts']) {
      expect(names, expected).toContain(expected);
    }
    const triggers = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all() as Array<{ name: string }>;
    expect(triggers.map((t) => t.name)).toEqual(
      expect.arrayContaining(['models_ai', 'models_ad', 'models_au', 'news_ai', 'news_ad', 'news_au']),
    );
  });

  it('ingère TOUS les fichiers public/data réels via POST /api/ingest (Bearer)', async () => {
    const models = readData<{ models: unknown[] }>('models.json');
    const providers = readData<{ providers: unknown[] }>('providers.json');
    const news = readData<{ items: unknown[] }>('news.json');
    const changelog = readData<{ entries: unknown[] }>('changelog.json');
    const alerts = readData<{ alerts: unknown[] }>('alerts.json');
    const tips = readData<{ tips: unknown[] }>('tips.json');
    const health = readData<{ runs: unknown[] }>('health.json');
    const meta = readData<Record<string, unknown>>('meta.json');

    const res = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        replace: true,
        snapshot: {
          models: models.models,
          providers: providers.providers,
          news: news.items,
          changelog: changelog.entries,
          alerts: alerts.alerts,
          tips: tips.tips,
          health: health.runs,
          meta,
        },
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; datasets: Record<string, { inserted: number }> };
    expect(body.ok).toBe(true);
    expect(body.datasets.models!.inserted).toBe(models.models.length);
    expect(body.datasets.providers!.inserted).toBe(providers.providers.length);
    expect(body.datasets.news!.inserted).toBe(news.items.length);
    expect(body.datasets.alerts!.inserted).toBe(alerts.alerts.length);
    expect(body.datasets.tips!.inserted).toBe(14);

    const count = (table: string) => (sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
    expect(count('models')).toBe(788);
    expect(count('providers')).toBe(127);
    expect(count('news')).toBe(news.items.length);
    expect(count('tips')).toBe(14);
    expect(count('alerts')).toBe(alerts.alerts.length);
    expect(count('health')).toBe(health.runs.length);
  });

  it('alimente l’index FTS5 models_fts et news_fts via triggers', () => {
    const modelsFts = sqlite.prepare("SELECT COUNT(*) AS c FROM models_fts WHERE models_fts MATCH 'gemma'").get() as { c: number };
    expect(modelsFts.c).toBeGreaterThan(0);
    const newsFts = sqlite.prepare("SELECT COUNT(*) AS c FROM news_fts WHERE news_fts MATCH 'deepseek'").get() as { c: number };
    expect(newsFts.c).toBeGreaterThan(0);
    // L'index externe reste cohérent avec la table de contenu
    sqlite.exec("INSERT INTO models_fts(models_fts) VALUES('integrity-check')");
    sqlite.exec("INSERT INTO news_fts(news_fts) VALUES('integrity-check')");
  });
});

describe('Routes worker (Hono) sur SQLite réel', () => {
  it('GET /api/health répond 200 avec db ok', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; db: string; version: string };
    expect(body.ok).toBe(true);
    expect(body.db).toBe('ok');
    expect(body.version).toBe('0.3.0');
  });

  it('GET /api/models pagine et filtre (total 788, limit/offset, tools, min_ctx)', async () => {
    const page = await call('/api/models?limit=5&offset=10&sort=quality');
    expect(page.status).toBe(200);
    const body = (await page.json()) as { count: number; total: number; models: Array<{ id: string }> };
    expect(body.count).toBe(5);
    expect(body.total).toBe(788);
    expect(new Set(body.models.map((m) => m.id)).size).toBe(5);

    const tools = (await (await call('/api/models?tools=1&limit=200')).json()) as { total: number; models: Array<{ tools: boolean }> };
    expect(tools.total).toBeGreaterThan(0);
    expect(tools.models.every((m) => m.tools)).toBe(true);

    const ctx = (await (await call('/api/models?min_ctx=200000&limit=50')).json()) as { models: Array<{ context_tokens: number }> };
    expect(ctx.models.every((m) => (m.context_tokens ?? 0) >= 200000)).toBe(true);
  });

  it('GET /api/models?q= interroge FTS5 et GET /api/models/:id renvoie le détail', async () => {
    const search = (await (await call('/api/models?q=gemma&limit=20')).json()) as { total: number; models: Array<{ id: string }> };
    expect(search.total).toBeGreaterThan(0);
    const id = search.models[0]!.id;
    const detail = await call(`/api/models/${encodeURIComponent(id)}`);
    expect(detail.status).toBe(200);
    const model = (await detail.json()) as { id: string; quality_score: number; verification_tier: string };
    expect(model.id).toBe(id);
    expect(model.verification_tier).toBeTruthy();

    const missing = await call('/api/models/inconnu/xyz:free');
    expect(missing.status).toBe(404);
  });

  it('GET /api/free-models.json respecte le format OpenAI list', async () => {
    const res = await call('/api/free-models.json?limit=50');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { object: string; data: Array<{ id: string; object: string; owned_by: string; context_length: number | null }> };
    expect(body.object).toBe('list');
    expect(body.data.length).toBe(50);
    expect(body.data[0]).toMatchObject({ object: 'model' });
    expect(typeof body.data[0]!.owned_by).toBe('string');
    expect(body.data[0]!.id).toMatch(/:free$|^[^/]+\/[^/]+$/);
  });

  it('GET /api/news filtre par langue et par FTS5, pagine', async () => {
    const fr = (await (await call('/api/news?lang=fr&limit=50')).json()) as { total: number; items: Array<{ lang: string; translationStatus: string }> };
    expect(fr.total).toBeGreaterThan(0);
    expect(fr.items.every((i) => i.lang === 'fr' && i.translationStatus === 'native_fr')).toBe(true);

    const q = (await (await call('/api/news?q=llm&limit=20')).json()) as { total: number };
    expect(q.total).toBeGreaterThan(0);

    const page1 = (await (await call('/api/news?limit=10&offset=0')).json()) as { items: Array<{ id: string }> };
    const page2 = (await (await call('/api/news?limit=10&offset=10')).json()) as { items: Array<{ id: string }> };
    expect(page1.items[0]!.id).not.toBe(page2.items[0]!.id);
  });

  it('GET /api/providers, /api/tips, /api/alerts, /api/changelog, /api/state, /api/overview', async () => {
    const providers = (await (await call('/api/providers?limit=10')).json()) as { total: number; providers: unknown[] };
    expect(providers.total).toBe(127);
    expect(providers.providers).toHaveLength(10);

    const tips = (await (await call('/api/tips')).json()) as { count: number; tips: unknown[] };
    expect(tips.count).toBe(14);

    const alerts = (await (await call('/api/alerts?limit=5')).json()) as { count: number; alerts: unknown[] };
    expect(alerts.count).toBe(5);

    const changelog = await call('/api/changelog?days=30');
    expect(changelog.status).toBe(200);

    const state = (await (await call('/api/state')).json()) as { sources: { total: number; ok: number } };
    expect(state.sources.total).toBeGreaterThan(30);

    const overview = (await (await call('/api/overview')).json()) as { counts: { models: number }; picks: { tools: unknown[] }; radar: unknown[] };
    expect(overview.counts.models).toBe(788);
    expect(overview.picks.tools.length).toBeGreaterThan(0);
    expect(overview.radar.length).toBeGreaterThan(0);
  });

  it('GET /api/tips, /api/alerts, /api/changelog renvoient generated_at et passent les schémas Zod', async () => {
    const tipsRes = await call('/api/tips');
    const tipsBody = await tipsRes.json();
    expect(typeof (tipsBody as { generated_at?: string }).generated_at).toBe('string');
    expect(TipsFileSchema.safeParse(tipsBody).success).toBe(true);

    const alertsRes = await call('/api/alerts?limit=5');
    const alertsBody = await alertsRes.json();
    expect(typeof (alertsBody as { generated_at?: string }).generated_at).toBe('string');
    expect(AlertsFileSchema.safeParse(alertsBody).success).toBe(true);

    const changelogRes = await call('/api/changelog?days=365');
    const changelogBody = await changelogRes.json();
    expect(typeof (changelogBody as { generated_at?: string }).generated_at).toBe('string');
    expect(ChangelogFileSchema.safeParse(changelogBody).success).toBe(true);
  });

  it('ETag : seconde requête identique -> 304', async () => {
    const first = await call('/api/tips');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    const second = await call('/api/tips', { headers: { 'if-none-match': etag! } });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
  });

  it('GET /rss.xml produit un XML valide et échappe les caractères spéciaux', async () => {
    const res = await call('/rss.xml?limit=10');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/rss+xml');
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0"');
    expect(xml.match(/<item>/g)?.length).toBe(10);
    // Aucune balise non échappée issue des données
    expect(xml).not.toMatch(/<script/i);
    expect(xml).toMatch(/&amp;|&lt;|&gt;|&apos;/);

    const filtered = await call('/rss.xml?tag=free&limit=5');
    expect(filtered.status).toBe(200);
    expect((await filtered.text())).toContain('[free]');
  });

  it('POST /api/ingest : 401 sans jeton, 401 mauvais jeton, 503 sans secret configuré', async () => {
    const noToken = await call('/api/ingest', { method: 'POST', body: '{}' });
    expect(noToken.status).toBe(401);

    const badToken = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: 'Bearer mauvais-jeton' },
      body: '{}',
    });
    expect(badToken.status).toBe(401);

    const unconfigured = await call('/api/ingest', { method: 'POST', body: '{}' }, makeEnv({ RADAR_INGEST_TOKEN: '' }));
    expect(unconfigured.status).toBe(503);
  });

  it('POST /api/ingest : 422 si un élément viole le schéma Zod, 400 si JSON invalide', async () => {
    const invalid = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ dataset: 'tips', items: [{ id: 'x' }], replace: false }),
    });
    expect(invalid.status).toBe(422);
    const body = (await invalid.json()) as { ok: boolean; errors: Array<{ dataset: string }> };
    expect(body.ok).toBe(false);
    expect(body.errors[0]!.dataset).toBe('tips');

    const badJson = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: '{oops',
    });
    expect(badJson.status).toBe(400);
  });

  it('POST /api/ingest par dataset (chunké) : ajout puis remplacement par run_id', async () => {
    const tips = (await (await call('/api/tips')).json()) as { tips: Array<Record<string, unknown>> };
    const extra = { ...tips.tips[0]!, id: 'tip_test_tmp' };
    const add = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', 'x-radar-run': 'run_test_a' },
      body: JSON.stringify({ dataset: 'tips', items: [...tips.tips, extra], replace: true }),
    });
    expect(add.status).toBe(200);
    expect(((await (await call('/api/tips')).json()) as { count: number }).count).toBe(15);

    // Un second run sans l'élément temporaire doit le supprimer (replace via run_id)
    const replace = await call('/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', 'x-radar-run': 'run_test_b' },
      body: JSON.stringify({ dataset: 'tips', items: tips.tips, replace: true }),
    });
    expect(replace.status).toBe(200);
    expect(((await (await call('/api/tips')).json()) as { count: number }).count).toBe(14);
  });

  it('/api/admin/* est fail-closed : 503 sans config, 401 sans JWT', async () => {
    const notConfigured = await call('/api/admin/status');
    expect(notConfigured.status).toBe(503);

    const configured = makeEnv({ ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', ADMIN_AUD: 'aud-123' });
    const noJwt = await call('/api/admin/status', {}, configured);
    expect(noJwt.status).toBe(401);

    const badJwt = await call('/api/admin/status', { headers: { 'cf-access-jwt-assertion': 'a.b.c' } }, configured);
    expect(badJwt.status).toBe(401);
  });

  it('CORS : origine autorisée reflétée, wildcard jamais renvoyé sur /api/ingest', async () => {
    const allowed = await call('/api/tips', { headers: { origin: 'https://app.example' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.example');

    const denied = await call('/api/tips', { headers: { origin: 'https://evil.example' } });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();

    const wildcardEnv = makeEnv({ ALLOWED_ORIGINS: '*' });
    const ingest = await call('/api/ingest', { method: 'POST', headers: { origin: 'https://evil.example' } }, wildcardEnv);
    expect(ingest.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('/img/* sans binding R2 -> 503 explicite', async () => {
    const res = await call('/img/https%3A%2F%2Fimages.example.com%2Fa.png');
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('r2_not_configured');
  });

  it('en-têtes de sécurité présents sur les réponses API', async () => {
    const res = await call('/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });
});
