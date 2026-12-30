import { useEffect, useMemo, useState } from 'react';
import { ArrowSquareOut, Copy, Lightbulb, Star } from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import { getPrefs, subscribePrefs, toggleInList } from '@/lib/prefs';
import { useSyncExternalStore } from 'react';
import { TIP_CATEGORY_LABELS } from '@/lib/labels';
import { Badge, CopyButton, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { Drawer } from '@/components/Drawer';
import type { Tip } from '@/data/types';

const EFFORT_TONE: Record<string, 'ok' | 'warn' | 'crit'> = { faible: 'ok', moyen: 'warn', eleve: 'crit' };

function TipAction({ tip }: { tip: Tip }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-bg">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5">
        <span className="mono-label flex items-center gap-1.5">
          <Copy size={11} /> À appliquer
        </span>
        <CopyButton text={tip.action} compact label="Copier l’action" />
      </div>
      <pre className="code-wrap scroll-thin overflow-x-hidden px-3 py-2.5 text-fg" tabIndex={0}>
        <code>{tip.action}</code>
      </pre>
    </div>
  );
}

export function Tips({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload } = useData();
  const qs = useQueryState(route, navigate);
  const prefs = useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
  const [category, setCategory] = useState('all');
  const [effort, setEffort] = useState('all');
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);

  const openId = qs.get('open');
  const current = data?.tips.find((t) => t.id === openId) ?? null;

  useEffect(() => {
    if (current) {
      const list = getPrefs().read;
      if (!list.includes(current.id)) toggleInList('read', current.id);
    }
  }, [current]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of data?.tips ?? []) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    return [...counts.entries()];
  }, [data?.tips]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.tips ?? []).filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (effort !== 'all' && t.effort !== effort) return false;
      if (favOnly && !prefs.favoritesTips.includes(t.id)) return false;
      if (q && !`${t.title} ${t.body} ${t.action} ${t.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data?.tips, category, effort, query, favOnly, prefs.favoritesTips]);

  if (status === 'error' && !data) {
    return <EmptyState title="Astuces indisponibles" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />;
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-14 w-full" />
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-44" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="M7 · Fiches pratiques"
        title="Astuces anti-gaspi"
        description={
          <>
            {data.tips.length} fiches actionnables pour économiser tokens, quotas et temps — rédigées pour fin 2026
            (prompt caching, HTTP 429, AGENTS.md, MCP vs SKILL.md, DeepSeek V4.1 Flash 1214…).
          </>
        }
        actions={
          <button type="button" className={`btn ${favOnly ? 'btn-primary' : ''}`} onClick={() => setFavOnly((v) => !v)}>
            <Star size={13} weight={favOnly ? 'fill' : 'regular'} /> Favoris ({prefs.favoritesTips.length})
          </button>
        }
      />

      <div className="card space-y-2.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            className="input max-w-xs"
            type="search"
            placeholder="Rechercher une astuce…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Rechercher une astuce"
          />
          <button type="button" className={`chip ${category === 'all' ? 'chip-active' : ''}`} onClick={() => setCategory('all')}>
            Toutes <span className="tnum font-mono">{data.tips.length}</span>
          </button>
          {categories.map(([c, count]) => (
            <button key={c} type="button" className={`chip ${category === c ? 'chip-active' : ''}`} onClick={() => setCategory(c)}>
              {TIP_CATEGORY_LABELS[c] ?? c} <span className="tnum font-mono">{count}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mono-label mr-1">Effort</span>
          {['all', 'faible', 'moyen', 'eleve'].map((e) => (
            <button key={e} type="button" className={`chip ${effort === e ? 'chip-active' : ''}`} onClick={() => setEffort(e)}>
              {e === 'all' ? 'Tous' : e}
            </button>
          ))}
          <span className="tnum ml-auto font-mono text-[11px] text-muted">{filtered.length} / {data.tips.length} fiches</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Aucune astuce" hint="Aucune fiche ne correspond à ces filtres." action={<button type="button" className="btn btn-primary mt-2" onClick={() => { setCategory('all'); setEffort('all'); setQuery(''); setFavOnly(false); }}>Réinitialiser</button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((t) => {
            const fav = prefs.favoritesTips.includes(t.id);
            return (
              <article key={t.id} data-kbd-item className="card flex flex-col p-4 data-[kbd-active=true]:border-ok">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="tech">
                    <Lightbulb size={10} /> {TIP_CATEGORY_LABELS[t.category] ?? t.category}
                  </Badge>
                  <Badge tone={EFFORT_TONE[t.effort] ?? 'muted'}>effort {t.effort}</Badge>
                  <button
                    type="button"
                    className="btn btn-ghost ml-auto px-1.5 py-1"
                    onClick={() => toggleInList('favoritesTips', t.id)}
                    aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                  >
                    <Star size={14} weight={fav ? 'fill' : 'regular'} className={fav ? 'text-warn' : ''} />
                  </button>
                </div>
                <button type="button" className="mt-2 text-left" onClick={() => qs.set({ open: t.id })}>
                  <h2 className="text-[14px] font-medium leading-snug text-fg hover:text-ok">{t.title}</h2>
                </button>
                <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-muted">{t.body}</p>
                <div className="mt-3">
                  <TipAction tip={t} />
                </div>
                {t.source_url && (
                  <a href={t.source_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 break-all font-mono text-[10.5px] text-tech hover:underline">
                    source <ArrowSquareOut size={10} className="shrink-0" />
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Drawer
        open={Boolean(current)}
        onClose={() => qs.set({ open: undefined })}
        title={current?.title ?? ''}
        subtitle={
          current && (
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone="tech">{TIP_CATEGORY_LABELS[current.category] ?? current.category}</Badge>
              <Badge tone={EFFORT_TONE[current.effort] ?? 'muted'}>effort {current.effort}</Badge>
            </span>
          )
        }
      >
        {current && (
          <div className="space-y-4">
            <p className="prose-read text-fg">{current.body}</p>
            <TipAction tip={current} />
            {current.source_url && (
              <a href={current.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-mono text-[11px] text-tech hover:underline">
                {current.source_url} <ArrowSquareOut size={11} className="shrink-0" />
              </a>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
