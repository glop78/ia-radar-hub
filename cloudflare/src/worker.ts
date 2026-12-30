import { Hono } from 'hono';
import type { Env } from './types';
import {
  boolParam,
  errorResponse,
  ftsQuery,
  jsonResponse,
  parseLimit,
  parseOffset,
  SECURITY_HEADERS,
  sha1Hex,
  textResponse,
} from './http';
import {
  getGeneratedAt,
  getMeta,
  getModel,
  listAlerts,
  listChangelog,
  listHealth,
  listModels,
  listNews,
  listProviders,
  listTips,
  mapModelRow,
  qAll,
  qFirst,
} from './db';
import { checkIngestAuth, verifyAdminJwt } from './auth';
import { ingestPayload, type IngestPayload } from './ingest';
import { buildRss } from './rss';
import { assertSafeUrl } from '../../packages/core/src/security';

const app = new Hono<{ Bindings: Env }>();

const CACHE = {
  long: 'public, max-age=600, stale-while-revalidate=1800',
  short: 'public, max-age=120, stale-while-revalidate=300',
  live: 'public, max-age=30, stale-while-revalidate=60',
  none: 'no-store',
};

/* ------------------------------------------------------------------ */
/* CORS preflight                                                      */
/* ------------------------------------------------------------------ */
app.options('*', (c) => {
  const origin = c.req.header('origin');
  const list = (c.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allow = origin && list.includes(origin) ? origin : '';
  return new Response(null, {
    status: 204,
    headers: {
      ...(allow ? { 'access-control-allow-origin': allow, 'access-control-allow-credentials': 'true' } : {}),
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, cf-access-jwt-assertion',
      'access-control-max-age': '86400',
      vary: 'Origin',
    },
  });
});

/* ------------------------------------------------------------------ */
/* Santé / état                                                        */
/* ------------------------------------------------------------------ */
app.get('/api/health', async (c) => {
  let db = 'ok';
  let generatedAt: string | null = null;
  try {
    const row = await qFirst<{ c: number }>(c.env, 'SELECT COUNT(*) AS c FROM models');
    if (!row) db = 'empty';
    const meta = await getMeta(c.env);
    generatedAt = typeof meta?.generated_at === 'string' ? meta.generated_at : null;
  } catch {
    db = 'error';
  }
  const body = {
    ok: db === 'ok' || db === 'empty',
    version: c.env.RADAR_VERSION ?? '0.3.0',
    db,
    generated_at: generatedAt,
    checked_at: new Date().toISOString(),
  };
  return jsonResponse(c.req.raw, c.env, body, { cacheControl: CACHE.live, status: body.ok ? 200 : 503 });
});

app.get('/api/state', async (c) => {
  const [meta, runs] = await Promise.all([getMeta(c.env), listHealth(c.env)]);
  const ok = runs.filter((r) => r.ok).length;
  return jsonResponse(
    c.req.raw,
    c.env,
    {
      generated_at: meta?.generated_at ?? null,
      meta,
      sources: { total: runs.length, ok, failed: runs.length - ok, runs },
    },
    { cacheControl: CACHE.short },
  );
});

/* ------------------------------------------------------------------ */
/* Vue d'ensemble                                                      */
/* ------------------------------------------------------------------ */
app.get('/api/overview', async (c) => {
  const env = c.env;
  const [meta, runs, topTools, topContext, topVision, topReasoning, latestNews, alerts] = await Promise.all([
    getMeta(env),
    listHealth(env),
    listModels(env, { tools: true, sort: 'quality', limit: 3, offset: 0 }),
    listModels(env, { sort: 'context', limit: 3, offset: 0 }),
    listModels(env, { vision: true, sort: 'quality', limit: 3, offset: 0 }),
    listModels(env, { reasoning: true, sort: 'quality', limit: 3, offset: 0 }),
    listNews(env, { limit: 8, offset: 0 }),
    listAlerts(env, { limit: 5 }),
  ]);
  const ok = runs.filter((r) => r.ok).length;
  return jsonResponse(
    c.req.raw,
    env,
    {
      generated_at: meta?.generated_at ?? null,
      counts: meta?.counts ?? null,
      degraded: meta?.degraded ?? null,
      health: { total: runs.length, ok, failed: runs.length - ok },
      picks: { tools: topTools.items, context: topContext.items, vision: topVision.items, reasoning: topReasoning.items },
      radar: latestNews.items,
      alerts,
    },
    { cacheControl: CACHE.short },
  );
});

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */
app.get('/api/providers', async (c) => {
  const url = new URL(c.req.url);
  const res = await listProviders(c.env, {
    q: url.searchParams.get('q') ?? undefined,
    eea: url.searchParams.get('eea') ?? undefined,
    free: boolParam(url.searchParams.get('free')) === true,
    limit: parseLimit(url.searchParams.get('limit'), 50, 200),
    offset: parseOffset(url.searchParams.get('offset')),
  });
  return jsonResponse(c.req.raw, c.env, { count: res.items.length, total: res.total, providers: res.items }, { cacheControl: CACHE.short });
});

/* ------------------------------------------------------------------ */
/* Modèles                                                             */
/* ------------------------------------------------------------------ */
function modelQueryFrom(url: URL) {
  const minCtx = Number(url.searchParams.get('min_ctx'));
  return {
    q: url.searchParams.get('q') ?? undefined,
    free: boolParam(url.searchParams.get('free')) === true,
    tools: boolParam(url.searchParams.get('tools')) === true,
    vision: boolParam(url.searchParams.get('vision')) === true,
    reasoning: boolParam(url.searchParams.get('reasoning')) === true,
    noCard: boolParam(url.searchParams.get('no_card')) === true,
    minCtx: Number.isFinite(minCtx) && minCtx > 0 ? Math.floor(minCtx) : undefined,
    eea: url.searchParams.get('eea') ?? undefined,
    provider: url.searchParams.get('provider') ?? undefined,
    status: url.searchParams.get('status') ?? undefined,
    sort: url.searchParams.get('sort') ?? 'quality',
    limit: parseLimit(url.searchParams.get('limit'), 50, 200),
    offset: parseOffset(url.searchParams.get('offset')),
  };
}

app.get('/api/models', async (c) => {
  const url = new URL(c.req.url);
  const q = modelQueryFrom(url);
  const res = await listModels(c.env, q);
  return jsonResponse(
    c.req.raw,
    c.env,
    { count: res.items.length, total: res.total, limit: q.limit, offset: q.offset, models: res.items },
    { cacheControl: CACHE.short },
  );
});

app.get('/api/models/:id{.+}', async (c) => {
  const id = decodeURIComponent(c.req.param('id'));
  const model = await getModel(c.env, id);
  if (!model) return errorResponse(c.req.raw, c.env, 404, 'not_found', `Modèle inconnu : ${id}`);
  return jsonResponse(c.req.raw, c.env, model, { cacheControl: CACHE.short });
});

/** Format compatible OpenAI / OmniRoute / free-llm-proxy-router. */
app.get('/api/free-models.json', async (c) => {
  const url = new URL(c.req.url);
  const limit = parseLimit(url.searchParams.get('limit'), 200, 500);
  const res = await listModels(c.env, { free: true, status: 'active', sort: 'quality', limit, offset: 0 });
  const body = {
    object: 'list',
    generated_at: (await getMeta(c.env))?.generated_at ?? null,
    data: res.items.map((m) => ({
      id: m.id,
      object: 'model',
      owned_by: m.provider,
      provider: m.provider_slug,
      context_length: m.context_tokens,
      max_output_tokens: m.max_output ?? null,
      supports_tools: m.tools,
      supports_vision: m.vision,
      supports_reasoning: m.reasoning,
      rate_limit: m.rate_limit ?? null,
      source_url: m.source_url,
      checked_at: m.checked_at,
    })),
  };
  return jsonResponse(c.req.raw, c.env, body, { cacheControl: CACHE.long });
});

/* ------------------------------------------------------------------ */
/* Actualités / changelog / alertes / tips                             */
/* ------------------------------------------------------------------ */
app.get('/api/news', async (c) => {
  const url = new URL(c.req.url);
  const limit = parseLimit(url.searchParams.get('limit'), 40, 200);
  const offset = parseOffset(url.searchParams.get('offset'));
  const res = await listNews(c.env, {
    lang: url.searchParams.get('lang') ?? undefined,
    q: url.searchParams.get('q') ?? undefined,
    tag: url.searchParams.get('tag') ?? undefined,
    source: url.searchParams.get('source') ?? undefined,
    limit,
    offset,
  });
  return jsonResponse(
    c.req.raw,
    c.env,
    { count: res.items.length, total: res.total, limit, offset, items: res.items },
    { cacheControl: CACHE.short },
  );
});

app.get('/api/changelog', async (c) => {
  const url = new URL(c.req.url);
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const [entries, generated_at] = await Promise.all([
    listChangelog(c.env, { days, limit: parseLimit(url.searchParams.get('limit'), 100, 500) }),
    getGeneratedAt(c.env),
  ]);
  return jsonResponse(c.req.raw, c.env, { generated_at, count: entries.length, entries }, { cacheControl: CACHE.short });
});

app.get('/api/alerts', async (c) => {
  const url = new URL(c.req.url);
  const [alerts, generated_at] = await Promise.all([
    listAlerts(c.env, {
      limit: parseLimit(url.searchParams.get('limit'), 50, 200),
      severity: url.searchParams.get('severity') ?? undefined,
      kind: url.searchParams.get('kind') ?? undefined,
    }),
    getGeneratedAt(c.env),
  ]);
  return jsonResponse(c.req.raw, c.env, { generated_at, count: alerts.length, alerts }, { cacheControl: CACHE.short });
});

app.get('/api/tips', async (c) => {
  const [tips, generated_at] = await Promise.all([listTips(c.env), getGeneratedAt(c.env)]);
  return jsonResponse(c.req.raw, c.env, { generated_at, count: tips.length, tips }, { cacheControl: CACHE.long });
});

/* ------------------------------------------------------------------ */
/* RSS                                                                 */
/* ------------------------------------------------------------------ */
app.get('/rss.xml', async (c) => {
  const url = new URL(c.req.url);
  const tag = url.searchParams.get('tag') ?? undefined;
  const limit = parseLimit(url.searchParams.get('limit'), 30, 100);
  const res = await listNews(c.env, { lang: url.searchParams.get('lang') ?? undefined, tag, limit, offset: 0 });
  const xml = buildRss({
    title: tag ? `AI Radar Hub — ${tag}` : 'AI Radar Hub — Actualités IA',
    link: `${url.origin}/rss.xml${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`,
    description: 'Gratuités, quotas, promos et actualités IA vérifiées (0 €).',
    items: res.items,
    tag,
  });
  return textResponse(c.req.raw, c.env, xml, 'application/rss+xml; charset=utf-8', { cacheControl: CACHE.short });
});

/* ------------------------------------------------------------------ */
/* Proxy d'images (R2 optionnel + anti-SSRF + allowlist)               */
/* ------------------------------------------------------------------ */
const MAX_IMG_BYTES = 3 * 1024 * 1024;

app.get('/img/*', async (c) => {
  if (!c.env.SNAPSHOTS) {
    return errorResponse(c.req.raw, c.env, 503, 'r2_not_configured', 'Proxy d’images indisponible : binding R2 SNAPSHOTS absent (optionnel, carte bancaire requise).');
  }
  const raw = c.req.param('*');
  if (!raw) return errorResponse(c.req.raw, c.env, 400, 'missing_url', 'URL cible manquante : /img/<url-encodée>');
  let target: URL;
  try {
    target = assertSafeUrl(decodeURIComponent(raw));
  } catch (err) {
    return errorResponse(c.req.raw, c.env, 400, 'invalid_url', err instanceof Error ? err.message : 'URL invalide');
  }
  const allow = (c.env.IMG_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!allow.includes(target.hostname.toLowerCase())) {
    return errorResponse(c.req.raw, c.env, 403, 'host_not_allowed', `Hôte non autorisé : ${target.hostname}`);
  }
  const key = `img/${await sha1Hex(target.toString())}`;
  const cached = await c.env.SNAPSHOTS.get(key);
  if (cached) {
    const body = await cached.arrayBuffer();
    return new Response(body, {
      headers: {
        'content-type': cached.httpMetadata?.contentType ?? 'image/png',
        'cache-control': 'public, max-age=86400, immutable',
        ...SECURITY_HEADERS,
      },
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target.toString(), { signal: controller.signal, headers: { accept: 'image/*' } });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) {
      return errorResponse(c.req.raw, c.env, 502, 'bad_upstream', 'La cible n’est pas une image valide.');
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_IMG_BYTES) {
      return errorResponse(c.req.raw, c.env, 413, 'too_large', 'Image trop volumineuse (> 3 Mo).');
    }
    await c.env.SNAPSHOTS.put(key, buf, { httpMetadata: { contentType: type } });
    return new Response(buf, {
      headers: { 'content-type': type, 'cache-control': 'public, max-age=86400, immutable', ...SECURITY_HEADERS },
    });
  } catch {
    return errorResponse(c.req.raw, c.env, 504, 'upstream_timeout', 'Délai dépassé lors du téléchargement de l’image.');
  } finally {
    clearTimeout(timer);
  }
});

/* ------------------------------------------------------------------ */
/* Ingestion (Bearer constant-time)                                    */
/* ------------------------------------------------------------------ */
app.post('/api/ingest', async (c) => {
  const auth = checkIngestAuth(c.req.raw, c.env);
  if (!auth.ok) {
    const msg = auth.status === 503 ? 'RADAR_INGEST_TOKEN non configuré sur le Worker.' : 'Jeton Bearer absent ou invalide.';
    return errorResponse(c.req.raw, c.env, auth.status, auth.code, msg);
  }
  let payload: IngestPayload;
  try {
    payload = (await c.req.json()) as IngestPayload;
  } catch {
    return errorResponse(c.req.raw, c.env, 400, 'invalid_json', 'Corps JSON invalide.');
  }
  if (!payload || typeof payload !== 'object') {
    return errorResponse(c.req.raw, c.env, 400, 'invalid_payload', 'Payload attendu : {dataset, items, replace} ou {snapshot}.');
  }
  const now = new Date().toISOString();
  const runId = c.req.header('x-radar-run') ?? `run_${Date.now()}`;
  try {
    const result = await ingestPayload(c.env, payload, runId, now);
    if (!result.ok) {
      return jsonResponse(c.req.raw, c.env, { ok: false, run_id: runId, datasets: result.datasets, errors: result.errors }, { status: 422, cacheControl: CACHE.none });
    }
    return jsonResponse(c.req.raw, c.env, { ok: true, run_id: runId, datasets: result.datasets }, { cacheControl: CACHE.none });
  } catch (err) {
    return errorResponse(c.req.raw, c.env, 500, 'ingest_failed', err instanceof Error ? err.message : 'Erreur d’ingestion');
  }
});

/* ------------------------------------------------------------------ */
/* Admin (JWT Cloudflare Access, fail-closed)                          */
/* ------------------------------------------------------------------ */
app.get('/api/admin/status', async (c) => {
  const auth = await verifyAdminJwt(c.req.raw, c.env);
  if (!auth.ok) return errorResponse(c.req.raw, c.env, auth.status, auth.code, 'Accès administrateur refusé.');
  const [meta, runs, counts] = await Promise.all([
    getMeta(c.env),
    listHealth(c.env),
    qAll<{ dataset: string; n: number }>(
      c.env,
      "SELECT 'models' AS dataset, COUNT(*) AS n FROM models UNION ALL SELECT 'providers', COUNT(*) FROM providers UNION ALL SELECT 'news', COUNT(*) FROM news UNION ALL SELECT 'alerts', COUNT(*) FROM alerts UNION ALL SELECT 'tips', COUNT(*) FROM tips",
    ),
  ]);
  return jsonResponse(
    c.req.raw,
    c.env,
    { admin: auth.email ?? 'access', meta, counts, health: runs, checked_at: new Date().toISOString() },
    { cacheControl: CACHE.none },
  );
});

app.post('/api/admin/sync', async (c) => {
  const auth = await verifyAdminJwt(c.req.raw, c.env);
  if (!auth.ok) return errorResponse(c.req.raw, c.env, auth.status, auth.code, 'Accès administrateur refusé.');
  const dispatched = await dispatchWorkflow(c.env);
  return jsonResponse(c.req.raw, c.env, { dispatched }, { cacheControl: CACHE.none, status: dispatched.ok ? 202 : 503 });
});

/* ------------------------------------------------------------------ */
/* GitHub workflow_dispatch (anti-pause 60 j)                          */
/* ------------------------------------------------------------------ */
async function dispatchWorkflow(env: Env): Promise<{ ok: boolean; detail: string }> {
  const repo = env.GITHUB_REPO?.trim();
  const token = env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!repo || !token) return { ok: false, detail: 'GITHUB_REPO ou GITHUB_DISPATCH_TOKEN absent' };
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/radar-sync.yml/dispatches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'user-agent': 'ai-radar-hub-worker',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    return { ok: res.ok, detail: res.ok ? 'workflow_dispatch envoyé' : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : 'erreur réseau' };
  }
}

/* ------------------------------------------------------------------ */
/* 404 : API en JSON, sinon assets statiques                           */
/* ------------------------------------------------------------------ */
app.notFound(async (c) => {
  const path = new URL(c.req.url).pathname;
  if (path.startsWith('/api/')) {
    return errorResponse(c.req.raw, c.env, 404, 'not_found', `Route inconnue : ${path}`);
  }
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
});

app.onError((err, c) => errorResponse(c.req.raw, c.env, 500, 'internal_error', err.message || 'Erreur interne'));

export default {
  fetch: app.fetch,
  // Cron « 17 */6 * * * » : réveille GitHub Actions (les crons GitHub s'arrêtent après 60 j d'inactivité).
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const res = await dispatchWorkflow(env);
        if (!res.ok) console.log(`[cron] dispatch non effectué : ${res.detail}`);
      })(),
    );
  },
};

export { app, mapModelRow, ftsQuery };
