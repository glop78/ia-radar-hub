import {
  AlertsFileSchema,
  ChangelogFileSchema,
  HealthFileSchema,
  MetaFileSchema,
  ModelsFileSchema,
  NewsFileSchema,
  ProvidersFileSchema,
  TipsFileSchema,
} from '@core/schema';
import type { DataSourceMode, Dataset, MetaFile, NewsItem, SourceRun } from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';
const DATA_DIR = './data';

/** URL d'API relative par défaut (compatible sous-dossier GitHub Pages). */
function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : `.${path}`;
}

function withTimeout(ms: number): { signal: AbortSignal; done: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, done: () => clearTimeout(timer) };
}

async function fetchJson(url: string, timeoutMs = 12_000): Promise<unknown> {
  const { signal, done } = withTimeout(timeoutMs);
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
    return (await res.json()) as unknown;
  } finally {
    done();
  }
}

async function probeApi(): Promise<boolean> {
  if (STATIC_MODE) return false;
  try {
    const { signal, done } = withTimeout(2_500);
    try {
      const res = await fetch(apiUrl('/api/health'), { signal, headers: { Accept: 'application/json' } });
      if (!res.ok) return false;
      const body = (await res.json()) as { ok?: boolean };
      return body.ok === true;
    } finally {
      done();
    }
  } catch {
    return false;
  }
}

/** Pagine les endpoints API plafonnés (200 max par page côté Worker). */
async function fetchPaged<T>(path: string, key: string, pageSize = 200, maxPages = 12): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const offset = page * pageSize;
    const body = (await fetchJson(`${apiUrl(path)}?limit=${pageSize}&offset=${offset}`)) as Record<string, unknown>;
    const rows = (body[key] as T[] | undefined) ?? [];
    out.push(...rows);
    const total = typeof body.total === 'number' ? body.total : rows.length;
    if (rows.length === 0 || out.length >= total) break;
  }
  return out;
}

function warn(warnings: string[], label: string, error: unknown): void {
  const msg = error instanceof Error ? error.message : String(error);
  warnings.push(`${label} : ${msg}`);
  console.warn(`[ai-radar-hub] ${label} invalide : ${msg}`);
}

async function loadFromApi(): Promise<{ dataset: Dataset; warnings: string[] }> {
  const warnings: string[] = [];
  const [stateRaw, modelsRaw, providersRaw, newsRaw, tipsRaw, alertsRaw, changelogRaw] = await Promise.all([
    fetchJson(apiUrl('/api/state')),
    fetchPaged<unknown>('/api/models', 'models'),
    fetchPaged<unknown>('/api/providers', 'providers'),
    fetchPaged<unknown>('/api/news', 'items'),
    fetchJson(apiUrl('/api/tips')),
    fetchJson(apiUrl('/api/alerts')),
    fetchJson(apiUrl('/api/changelog?days=365')),
  ]);

  const state = stateRaw as {
    generated_at?: string;
    meta?: MetaFile;
    sources?: { total?: number; ok?: number; failed?: number; runs?: SourceRun[] };
  };
  const metaParsed = MetaFileSchema.safeParse(state.meta);
  if (!metaParsed.success) throw new Error('Méta-données API invalides');
  const meta = metaParsed.data;

  const modelsParsed = ModelsFileSchema.shape.models.safeParse(modelsRaw);
  if (!modelsParsed.success) warn(warnings, 'models', modelsParsed.error.message.slice(0, 160));
  const providersParsed = ProvidersFileSchema.shape.providers.safeParse(providersRaw);
  if (!providersParsed.success) warn(warnings, 'providers', providersParsed.error.message.slice(0, 160));
  const newsParsed = NewsFileSchema.shape.items.safeParse(newsRaw);
  if (!newsParsed.success) warn(warnings, 'news', newsParsed.error.message.slice(0, 160));
  const tipsParsed = TipsFileSchema.safeParse(tipsRaw);
  if (!tipsParsed.success) warn(warnings, 'tips', tipsParsed.error.message.slice(0, 160));
  const alertsParsed = AlertsFileSchema.safeParse(alertsRaw);
  if (!alertsParsed.success) warn(warnings, 'alerts', alertsParsed.error.message.slice(0, 160));
  const changelogParsed = ChangelogFileSchema.safeParse(changelogRaw);
  if (!changelogParsed.success) warn(warnings, 'changelog', changelogParsed.error.message.slice(0, 160));

  const runs = state.sources?.runs ?? [];
  const health = HealthFileSchema.parse({
    generated_at: state.generated_at ?? meta.generated_at,
    runs,
    summary: {
      total: state.sources?.total ?? runs.length,
      ok: state.sources?.ok ?? runs.filter((r) => r.ok).length,
      failed: state.sources?.failed ?? runs.filter((r) => !r.ok).length,
    },
  });

  return {
    warnings,
    dataset: {
      meta,
      models: modelsParsed.success ? modelsParsed.data : ((modelsRaw as Dataset['models']) ?? []),
      providers: providersParsed.success ? providersParsed.data : ((providersRaw as Dataset['providers']) ?? []),
      news: newsParsed.success ? newsParsed.data : ((newsRaw as Dataset['news']) ?? []),
      alerts: alertsParsed.success ? alertsParsed.data.alerts : [],
      changelog: changelogParsed.success ? changelogParsed.data.entries : [],
      tips: tipsParsed.success ? tipsParsed.data.tips : [],
      health,
    },
  };
}

async function loadFromStatic(): Promise<{ dataset: Dataset; warnings: string[] }> {
  const warnings: string[] = [];
  const [metaRaw, modelsRaw, providersRaw, newsRaw, tipsRaw, alertsRaw, changelogRaw, healthRaw] = await Promise.all([
    fetchJson(`${DATA_DIR}/meta.json`),
    fetchJson(`${DATA_DIR}/models.json`),
    fetchJson(`${DATA_DIR}/providers.json`),
    fetchJson(`${DATA_DIR}/news.json`),
    fetchJson(`${DATA_DIR}/tips.json`),
    fetchJson(`${DATA_DIR}/alerts.json`),
    fetchJson(`${DATA_DIR}/changelog.json`),
    fetchJson(`${DATA_DIR}/health.json`),
  ]);

  const meta = MetaFileSchema.parse(metaRaw);

  const modelsParsed = ModelsFileSchema.safeParse(modelsRaw);
  if (!modelsParsed.success) warn(warnings, 'models.json', modelsParsed.error.message.slice(0, 160));
  const providersParsed = ProvidersFileSchema.safeParse(providersRaw);
  if (!providersParsed.success) warn(warnings, 'providers.json', providersParsed.error.message.slice(0, 160));
  const newsParsed = NewsFileSchema.safeParse(newsRaw);
  if (!newsParsed.success) warn(warnings, 'news.json', newsParsed.error.message.slice(0, 160));
  const tipsParsed = TipsFileSchema.safeParse(tipsRaw);
  if (!tipsParsed.success) warn(warnings, 'tips.json', tipsParsed.error.message.slice(0, 160));
  const alertsParsed = AlertsFileSchema.safeParse(alertsRaw);
  if (!alertsParsed.success) warn(warnings, 'alerts.json', alertsParsed.error.message.slice(0, 160));
  const changelogParsed = ChangelogFileSchema.safeParse(changelogRaw);
  if (!changelogParsed.success) warn(warnings, 'changelog.json', changelogParsed.error.message.slice(0, 160));
  const healthParsed = HealthFileSchema.safeParse(healthRaw);
  if (!healthParsed.success) warn(warnings, 'health.json', healthParsed.error.message.slice(0, 160));

  return {
    warnings,
    dataset: {
      meta,
      models: modelsParsed.success ? modelsParsed.data.models : ((modelsRaw as { models?: Dataset['models'] }).models ?? []),
      providers: providersParsed.success
        ? providersParsed.data.providers
        : ((providersRaw as { providers?: Dataset['providers'] }).providers ?? []),
      news: newsParsed.success ? newsParsed.data.items : ((newsRaw as { items?: Dataset['news'] }).items ?? []),
      alerts: alertsParsed.success ? alertsParsed.data.alerts : ((alertsRaw as { alerts?: Dataset['alerts'] }).alerts ?? []),
      changelog: changelogParsed.success
        ? changelogParsed.data.entries
        : ((changelogRaw as { entries?: Dataset['changelog'] }).entries ?? []),
      tips: tipsParsed.success ? tipsParsed.data.tips : ((tipsRaw as { tips?: Dataset['tips'] }).tips ?? []),
      health: healthParsed.success
        ? healthParsed.data
        : { generated_at: meta.generated_at, runs: [], summary: { total: 0, ok: 0, failed: 0 } },
    },
  };
}

/** Charge les données : API live si disponible, sinon snapshots `./data/*.json`. */
export async function loadDataset(): Promise<{ mode: DataSourceMode; dataset: Dataset; warnings: string[] }> {
  const apiOk = await probeApi();
  if (apiOk) {
    try {
      const { dataset, warnings } = await loadFromApi();
      return { mode: 'api', dataset, warnings };
    } catch (error) {
      console.warn('[ai-radar-hub] API indisponible, repli sur les snapshots statiques', error);
    }
  }
  try {
    const { dataset, warnings } = await loadFromStatic();
    return { mode: 'static', dataset, warnings };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Impossible de charger les données (API et snapshots indisponibles) : ${msg}`);
  }
}

/** Filtre les actus pour les pages (exposé pour les tests). */
export function filterNews(
  items: NewsItem[],
  opts: { lang?: 'all' | 'fr' | 'auto_fr' | 'en'; source?: string; q?: string; tag?: string },
): NewsItem[] {
  const q = (opts.q ?? '').trim().toLowerCase();
  return items.filter((n) => {
    if (opts.lang === 'fr' && n.translationStatus !== 'native_fr') return false;
    if (opts.lang === 'auto_fr' && n.translationStatus !== 'auto_fr') return false;
    if (opts.lang === 'en' && n.lang !== 'en') return false;
    if (opts.source && n.source !== opts.source) return false;
    if (opts.tag && !n.tags.includes(opts.tag)) return false;
    if (q) {
      const hay = `${n.title} ${n.titleOriginal} ${n.summary_fr} ${n.summaryOriginal} ${n.source}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
