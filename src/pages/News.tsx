import { useEffect, useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  Download,
  Newspaper,
  Rss,
  Sparkle,
  Star,
} from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import { filterNews } from '@/data/client';
import { formatDate, formatNumber, readingMinutes, relativeTime } from '@/lib/format';
import { buildOpml, datedFilename, downloadText } from '@/lib/opml';
import { toggleInList, getPrefs, subscribePrefs } from '@/lib/prefs';
import { useSyncExternalStore } from 'react';
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { Drawer } from '@/components/Drawer';
import { NewsCard, groupByCluster, langBadge } from '@/components/NewsCard';
import { useToast } from '@/components/Toast';
import type { NewsItem } from '@/data/types';

const LANGS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Toutes' },
  { value: 'fr', label: 'Français natif' },
  { value: 'auto_fr', label: 'Traduites FR' },
  { value: 'en', label: 'Original EN' },
];

const PERIODS: Array<{ value: string; label: string; ms: number }> = [
  { value: '24h', label: '24 h', ms: 86_400_000 },
  { value: '7d', label: '7 jours', ms: 7 * 86_400_000 },
  { value: '30d', label: '30 jours', ms: 30 * 86_400_000 },
  { value: 'all', label: 'Tout', ms: 0 },
];

export function News({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload, mode } = useData();
  const qs = useQueryState(route, navigate);
  const toast = useToast();
  const prefs = useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
  const [showHidden, setShowHidden] = useState(false);
  const [aiSummary, setAiSummary] = useState<{ id: string; text: string; state: 'loading' | 'ok' | 'error' } | null>(null);

  const lang = qs.get('lang', 'all');
  const period = qs.get('period', 'all');
  const source = qs.get('source');
  const scope = qs.get('scope', 'all');
  const sort = qs.get('sort', 'recent');
  const q = qs.get('q');
  const openId = qs.get('open');

  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => qs.set({ q: search || undefined }), 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of data?.news ?? []) counts.set(n.source, (counts.get(n.source) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data?.news]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const periodMs = PERIODS.find((p) => p.value === period)?.ms ?? 0;
    const cutoff = periodMs > 0 ? Date.now() - periodMs : 0;
    let items = filterNews(data.news, { lang: lang as 'all' | 'fr' | 'auto_fr' | 'en', source: source || undefined, q });
    if (periodMs > 0) items = items.filter((n) => Date.parse(n.published_at) >= cutoff);
    if (scope === 'editorial') {
      items = items.filter(
        (n) => n.source_kind !== 'github' && !n.tags.includes('release') && !n.tags.includes('harness') && n.source !== 'Hacker News',
      );
    }
    if (scope === 'releases') items = items.filter((n) => n.source_kind === 'github' || n.tags.includes('release') || n.tags.includes('harness'));
    if (!showHidden) items = items.filter((n) => !prefs.hidden.includes(n.id));
    if (sort === 'score') items = [...items].sort((a, b) => b.score - a.score || b.published_at.localeCompare(a.published_at));
    else items = [...items].sort((a, b) => b.published_at.localeCompare(a.published_at));
    return items;
  }, [data, lang, period, source, scope, q, sort, showHidden, prefs.hidden]);

  const groups = useMemo(() => groupByCluster(filtered), [filtered]);
  const current = data?.news.find((n) => n.id === openId) ?? null;
  const [showOriginalDrawer, setShowOriginalDrawer] = useState(false);
  useEffect(() => setShowOriginalDrawer(false), [openId]);

  useEffect(() => {
    if (current) {
      const list = getPrefs().read;
      if (!list.includes(current.id)) toggleInList('read', current.id);
    }
  }, [current]);

  const openNews = (id: string) => qs.set({ open: id });

  async function summarize(n: NewsItem) {
    setAiSummary({ id: n.id, text: '', state: 'loading' });
    try {
      const res = await fetch('./api/ai/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: n.titleOriginal, text: `${n.summaryOriginal || n.excerpt}\n\n${n.summary_fr}`.trim() }),
      });
      if (res.status === 503) {
        setAiSummary({ id: n.id, text: 'Synthèse IA non configurée sur ce déploiement (clé absente ou mode statique).', state: 'error' });
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { summary?: string };
      setAiSummary({ id: n.id, text: json.summary ?? 'Réponse vide', state: 'ok' });
    } catch (e) {
      setAiSummary({ id: n.id, text: `Synthèse indisponible : ${e instanceof Error ? e.message : String(e)}`, state: 'error' });
    }
  }

  if (status === 'error' && !data) {
    return (
      <EmptyState title="Actualités indisponibles" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />
    );
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-14 w-full" />
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-32 w-full" />)}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="M3 · Veille dédupliquée"
        title="Actualités IA"
        description={
          <>
            {formatNumber(data.news.length)} actus issues de {sources.length} sources, regroupées par similarité. Traduction FR
            automatique mise en cache ; l’original reste toujours accessible.
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const xml = buildOpml(filtered, 'AI Radar Hub — Veille IA filtrée');
                downloadText(datedFilename('ai-radar-veille', 'opml'), xml, 'text/x-opml;charset=utf-8');
                toast.push(`${filtered.length} actus exportées en OPML 2.0`, 'ok');
              }}
            >
              <Download size={13} /> Export OPML
            </button>
            {mode === 'api' ? (
              <a className="btn" href="./rss.xml" target="_blank" rel="noopener noreferrer">
                <Rss size={13} /> RSS
              </a>
            ) : (
              <button type="button" className="btn" disabled title="Le flux RSS nécessite le Worker Cloudflare (mode API).">
                <Rss size={13} /> RSS (mode API)
              </button>
            )}
          </>
        }
      />

      <div className="card space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            className="input max-w-xs"
            type="search"
            placeholder="Rechercher dans les actus…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Rechercher une actualité"
          />
          {LANGS.map((l) => (
            <button
              key={l.value}
              type="button"
              className={`chip ${lang === l.value ? 'chip-active' : ''}`}
              onClick={() => qs.set({ lang: l.value === 'all' ? undefined : l.value })}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto py-1 text-[12px]" value={period} onChange={(e) => qs.set({ period: e.target.value === 'all' ? undefined : e.target.value })} aria-label="Période">
            {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <select className="input w-auto max-w-[220px] py-1 text-[12px]" value={source} onChange={(e) => qs.set({ source: e.target.value || undefined })} aria-label="Source">
            <option value="">Toutes les sources</option>
            {sources.map(([s, c]) => <option key={s} value={s}>{s} ({c})</option>)}
          </select>
          <select className="input w-auto py-1 text-[12px]" value={scope} onChange={(e) => qs.set({ scope: e.target.value === 'all' ? undefined : e.target.value })} aria-label="Périmètre">
            <option value="all">Périmètre : tout</option>
            <option value="editorial">Éditorial / hors bruit</option>
            <option value="releases">Releases GitHub / harnais</option>
          </select>
          <button
            type="button"
            className={`chip ${scope === 'editorial' ? 'chip-active' : ''}`}
            onClick={() => qs.set({ scope: scope === 'editorial' ? undefined : 'editorial' })}
            title="Sans releases GitHub ni bruit Hacker News"
          >
            Hors bruit / Éditorial
          </button>
          <select className="input w-auto py-1 text-[12px]" value={sort} onChange={(e) => qs.set({ sort: e.target.value === 'recent' ? undefined : e.target.value })} aria-label="Tri">
            <option value="recent">Plus récentes</option>
            <option value="score">Score éditorial</option>
          </select>
          <button type="button" className={`chip ${showHidden ? 'chip-active' : ''}`} onClick={() => setShowHidden((v) => !v)}>
            {showHidden ? 'Masquer les masquées' : `Afficher les masquées (${prefs.hidden.length})`}
          </button>
          <span className="tnum ml-auto font-mono text-[11px] text-muted">
            {formatNumber(filtered.length)} actus · {groups.length} sujets
          </span>
        </div>
      </div>

      {groups.length === 0 ? (
        <EmptyState title="Aucune actualité" hint="Aucune actu ne correspond aux filtres actifs." action={<button type="button" className="btn btn-primary mt-2" onClick={() => qs.reset()}>Réinitialiser</button>} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.slice(0, 120).map((g) => (
            <NewsCard
              key={g.primary.id}
              group={g}
              onOpen={() => openNews(g.primary.id)}
              favorite={prefs.favorites.includes(g.primary.id)}
              onFavorite={() => toggleInList('favorites', g.primary.id)}
              hidden={prefs.hidden.includes(g.primary.id)}
              onHide={() => toggleInList('hidden', g.primary.id)}
            />
          ))}
        </div>
      )}

      <Drawer
        open={Boolean(current)}
        onClose={() => qs.set({ open: undefined })}
        title={current ? (showOriginalDrawer ? current.titleOriginal : current.title) : ''}
        subtitle={
          current && (
            <span className="flex flex-wrap items-center gap-1.5">
              <span>{current.source}</span>
              <span className="text-line">·</span>
              <span>{formatDate(current.published_at)}</span>
              <span className="text-line">·</span>
              <span>{relativeTime(current.published_at)}</span>
              {langBadge(current)}
            </span>
          )
        }
        footer={
          current && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="btn" onClick={() => toggleInList('favorites', current.id)}>
                  <Star size={13} weight={prefs.favorites.includes(current.id) ? 'fill' : 'regular'} />
                  {prefs.favorites.includes(current.id) ? 'Favori' : 'Mettre en favori'}
                </button>
                <button type="button" className="btn" onClick={() => toggleInList('read', current.id)}>
                  {prefs.read.includes(current.id) ? 'Lu ✓' : 'Marquer comme lu'}
                </button>
                {current.lang === 'en' && (current.summary_fr || current.translationStatus === 'auto_fr') && (
                  <button type="button" className="btn" onClick={() => setShowOriginalDrawer((v) => !v)}>
                    {showOriginalDrawer ? 'Voir en FR' : "Voir l'original"}
                  </button>
                )}
              </div>
              <a className="btn btn-primary" href={current.url} target="_blank" rel="noopener noreferrer">
                Lire la source <ArrowSquareOut size={13} />
              </a>
            </div>
          )
        }
      >
        {current && (
          <article>
            <div className="prose-read text-fg">
              {(showOriginalDrawer ? current.summaryOriginal || current.excerpt : current.summary_fr || current.summaryOriginal || current.excerpt)
                .split(/\n{2,}/)
                .filter(Boolean)
                .map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              {!(current.summary_fr || current.summaryOriginal || current.excerpt) && (
                <p className="text-muted">Aucun résumé fourni par le flux. Ouvrez la source pour lire l’article complet.</p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              {current.tags.map((t) => (
                <span key={t} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">#{t}</span>
              ))}
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="mono-label flex items-center gap-1.5">
                  <Sparkle size={13} /> Synthèse IA (optionnelle)
                </h3>
                <button type="button" className="btn" onClick={() => void summarize(current)} disabled={aiSummary?.id === current.id && aiSummary.state === 'loading'}>
                  {aiSummary?.id === current.id && aiSummary.state === 'loading' ? 'Génération…' : 'Résumer via IA'}
                </button>
              </div>
              {aiSummary?.id === current.id && (
                <div className={`mt-2 rounded-[var(--radius-card)] border px-3 py-2 text-[12.5px] leading-relaxed ${aiSummary.state === 'error' ? 'border-line text-muted' : 'border-line bg-surface text-fg'}`}>
                  {aiSummary.text || 'Appel au endpoint /api/ai/summarize…'}
                </div>
              )}
              <p className="mt-2 text-[11px] text-muted">
                Envoyé uniquement au serveur configuré (clé côté serveur). Désactivé proprement (503) en mode statique ou sans clé.
              </p>
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mono-label mb-2">Provenance</h3>
              <dl className="space-y-1 text-[11.5px] text-muted">
                <div className="flex justify-between gap-3"><dt>Vérification</dt><dd className="font-mono">{current.verification_tier}</dd></div>
                <div className="flex justify-between gap-3"><dt>Vérifié le</dt><dd className="font-mono">{formatDate(current.checked_at)}</dd></div>
                <div className="flex justify-between gap-3"><dt>Score</dt><dd className="tnum font-mono">{current.score}</dd></div>
                <div className="flex justify-between gap-3"><dt>Cluster</dt><dd className="font-mono">{current.cluster_id}</dd></div>
              </dl>
              <a href={current.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex break-all font-mono text-[11px] text-tech hover:underline">
                {current.url}
              </a>
            </div>
          </article>
        )}
      </Drawer>
    </div>
  );
}
