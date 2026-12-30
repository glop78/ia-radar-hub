import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowSquareOut,
  Bell,
  Clock,
  Heartbeat,
  Lightning,
  Newspaper,
  ShieldCheck,
} from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { selectBriefing, contextBucket, isFreeNoCard, pickTopByProvider } from '@/lib/brief';
import { formatContext, formatNumber, readingMinutes, relativeTime } from '@/lib/format';
import { Badge, EmptyState, PageHeader, Skeleton, Stat } from '@/components/ui';
import { Sparkline } from '@/components/Sparkline';
import { PickColumn } from '@/components/PickColumn';
import type { ModelOffer } from '@/data/types';

const BUCKETS = ['< 32 K', '32 – 128 K', '128 – 200 K', '200 K – 1 M', '≥ 1 M', 'Inconnu'];

/** Top 3 par usage, avec au plus 1 modèle par fournisseur (diversité des directs). */
function topBy(models: ModelOffer[], pred: (m: ModelOffer) => boolean, cmp: (a: ModelOffer, b: ModelOffer) => number): ModelOffer[] {
  const eligible = models.filter((m) => m.status === 'active' && m.pricing.is_free && m.card_requirement === 'none' && pred(m));
  return pickTopByProvider(eligible, 3, cmp);
}

export function Overview({ navigate }: { navigate: (page: 'gratuits' | 'actus' | 'statut' | 'alertes', params?: Record<string, string | undefined>) => void }) {
  const { data, status, mode, error, reload, warnings } = useData();

  const derived = useMemo(() => {
    if (!data) return null;
    const active = data.models.filter((m) => m.status === 'active');
    const degraded = data.models.filter((m) => m.status === 'degraded');
    const freeNoCard = data.models.filter(isFreeNoCard);
    const briefing = selectBriefing(data.news, 5);
    const radar = selectBriefing(data.news, 8).slice(0, 8);
    const ctxCounts = BUCKETS.map((b) => data.models.filter((m) => contextBucket(m.context_tokens) === b).length);

    const providerCounts = new Map<string, number>();
    for (const m of data.models) providerCounts.set(m.provider, (providerCounts.get(m.provider) ?? 0) + 1);
    const topProviders = [...providerCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

    const dayCounts: number[] = [];
    const dayLabels: string[] = [];
    const now = Date.now();
    for (let i = 6; i >= 0; i -= 1) {
      const start = new Date(now - i * 86_400_000);
      start.setHours(0, 0, 0, 0);
      const end = start.getTime() + 86_400_000;
      const count = data.news.filter((n) => {
        const t = Date.parse(n.published_at);
        return t >= start.getTime() && t < end;
      }).length;
      dayCounts.push(count);
      dayLabels.push(start.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }));
    }

    const failedRuns = data.health.runs.filter((r) => !r.ok);
    const medianMs = (() => {
      const arr = data.health.runs.filter((r) => r.ok).map((r) => r.ms).sort((a, b) => a - b);
      if (arr.length === 0) return 0;
      return arr[Math.floor(arr.length / 2)] ?? 0;
    })();

    return {
      active,
      degraded,
      freeNoCard,
      briefing,
      radar,
      ctxCounts,
      topProviders,
      dayCounts,
      dayLabels,
      failedRuns,
      medianMs,
      autoFr: data.news.filter((n) => n.translationStatus === 'auto_fr').length,
      nativeFr: data.news.filter((n) => n.translationStatus === 'native_fr').length,
    };
  }, [data]);

  if (status === 'error' && !data) {
    return (
      <EmptyState
        title="Données indisponibles"
        hint={error ?? 'Ni l’API ni les snapshots ./data/*.json n’ont pu être chargés.'}
        action={
          <button type="button" className="btn btn-primary mt-2" onClick={reload}>
            Réessayer
          </button>
        }
      />
    );
  }

  if (!data || !derived) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const toolsTop = topBy(data.models, (m) => m.tools, (a, b) => b.quality_score - a.quality_score);
  const ctxTop = topBy(data.models, (m) => (m.context_tokens ?? 0) >= 200_000, (a, b) => b.quality_score - a.quality_score);
  const visionTop = topBy(data.models, (m) => m.vision, (a, b) => b.quality_score - a.quality_score);
  const reasonTop = topBy(data.models, (m) => m.reasoning, (a, b) => b.quality_score - a.quality_score);

  const openModel = (id: string) => navigate('gratuits', { open: id });

  return (
    <div className="space-y-7">
      <PageHeader
        kicker={`Snapshot ${data.meta.reference_date} · ${mode === 'api' ? 'API live' : 'snapshot statique vérifié'}`}
        title="Briefing du jour"
        description={
          <>
            Les gratuités, quotas et promos IA réellement vérifiés — {formatNumber(data.meta.counts.models)} offres,{' '}
            {formatNumber(data.meta.counts.providers)} fournisseurs, {data.meta.ok_count}/{data.meta.source_count} sources
            actives. Aucune carte bancaire, aucun abonnement.
          </>
        }
        actions={
          <>
            <button type="button" className="btn btn-primary" onClick={() => navigate('gratuits')}>
              Explorer les gratuits <ArrowRight size={13} />
            </button>
            <button type="button" className="btn" onClick={() => navigate('alertes')}>
              <Bell size={13} /> {data.alerts.length} alertes
            </button>
          </>
        }
      />

      <section aria-label="Briefing éditorial">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="mono-label flex items-center gap-1.5">
            <Newspaper size={13} /> 5 actus éditoriales à lire
          </h2>
          <a href="#/actus" className="text-[11.5px] text-tech hover:underline">
            Tout le fil ({data.news.length})
          </a>
        </div>
        {derived.briefing.length === 0 ? (
          <EmptyState title="Aucune actu éditoriale" hint="Les flux n’ont pas retourné d’article exploitable." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {derived.briefing.map((n, i) => (
              <article
                key={n.id}
                data-kbd-item
                data-kbd-active="false"
                className="card card-hover flex flex-col p-3.5 data-[kbd-active=true]:border-ok"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tnum font-mono text-[10px] text-muted">0{i + 1}</span>
                  <Badge tone={n.translationStatus === 'native_fr' ? 'ok' : n.translationStatus === 'auto_fr' ? 'tech' : 'muted'}>
                    {n.translationStatus === 'native_fr' ? 'FR' : n.translationStatus === 'auto_fr' ? 'Traduit FR' : 'EN'}
                  </Badge>
                </div>
                <button
                  type="button"
                  className="mt-2 flex-1 text-left"
                  onClick={() => navigate('actus', { open: n.id })}
                >
                  <h3 className="text-[13px] font-medium leading-snug text-fg hover:text-ok">{n.title}</h3>
                  <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-muted">
                    {n.summary_fr || n.summaryOriginal || n.excerpt}
                  </p>
                </button>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2 text-[10.5px] text-muted">
                  <span className="truncate">{n.source}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Clock size={11} /> {readingMinutes(n.summary_fr || n.excerpt)} min
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Indicateurs clés">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card flex flex-col justify-between gap-3 px-4 py-3">
            <Stat
              label="Modèles gratuits"
              value={formatNumber(data.meta.counts.models)}
              sub={`${derived.active.length} actifs · ${derived.degraded.length} dégradés · ${derived.freeNoCard.length} sans CB`}
              tone="ok"
            />
            <Sparkline values={derived.ctxCounts} labels={BUCKETS} tone="var(--color-ok)" />
          </div>
          <div className="card flex flex-col justify-between gap-3 px-4 py-3">
            <Stat
              label="Fournisseurs"
              value={formatNumber(data.meta.counts.providers)}
              sub={`Top : ${derived.topProviders[0]?.[0] ?? '—'} (${derived.topProviders[0]?.[1] ?? 0} offres)`}
              tone="tech"
            />
            <Sparkline values={derived.topProviders.map((p) => p[1])} labels={derived.topProviders.map((p) => p[0])} tone="var(--color-tech)" />
          </div>
          <div className="card flex flex-col justify-between gap-3 px-4 py-3">
            <Stat
              label="Actualités"
              value={formatNumber(data.meta.counts.news)}
              sub={`${derived.nativeFr} FR natifs · ${derived.autoFr} traduits FR · 7 derniers jours`}
              tone="muted"
            />
            <Sparkline values={derived.dayCounts} labels={derived.dayLabels} tone="var(--color-warn)" />
          </div>
          <div className="card flex flex-col justify-between gap-3 px-4 py-3">
            <Stat
              label="Santé des sources"
              value={`${data.meta.ok_count}/${data.meta.source_count}`}
              sub={`Latence médiane ${formatNumber(derived.medianMs)} ms · ${derived.failedRuns.length} source(s) en échec`}
              tone={derived.failedRuns.length === 0 ? 'ok' : 'warn'}
            />
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <ShieldCheck size={13} className="text-ok" />
              {mode === 'api' ? 'API Cloudflare D1 live' : 'Snapshots JSON validés Zod'}
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Top choix gratuits par usage">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="mono-label flex items-center gap-1.5">
            <Lightning size={13} /> Top choix gratuits par usage
          </h2>
          <span className="text-[11px] text-muted">Actifs · sans carte bancaire · triés par score heuristique</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <PickColumn title="Outils / function calling" hint="tools" models={toolsTop} onOpen={openModel} />
          <PickColumn title="Contexte long" hint="≥ 200 K" models={ctxTop} onOpen={openModel} />
          <PickColumn title="Vision" hint="image" models={visionTop} onOpen={openModel} />
          <PickColumn title="Raisonnement" hint="thinking" models={reasonTop} onOpen={openModel} />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section aria-label="Radar express">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="mono-label flex items-center gap-1.5">
              <Newspaper size={13} /> Radar express
            </h2>
            <a href="#/actus" className="text-[11.5px] text-tech hover:underline">
              Ouvrir le fil
            </a>
          </div>
          <div className="card divide-y divide-line">
            {derived.radar.map((n) => (
              <button
                key={n.id}
                type="button"
                data-kbd-item
                onClick={() => navigate('actus', { open: n.id })}
                className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
              >
                <span className="tnum mt-0.5 shrink-0 font-mono text-[10.5px] text-muted">{relativeTime(n.published_at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] leading-snug text-fg">{n.title}</span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-muted">
                    {n.source} · {n.tags.slice(0, 3).join(', ') || 'sans tag'}
                  </span>
                </span>
                <ArrowSquareOut size={13} className="mt-1 shrink-0 text-muted" />
              </button>
            ))}
          </div>
        </section>

        <section aria-label="Santé du stack">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="mono-label flex items-center gap-1.5">
              <Heartbeat size={13} /> Santé du stack
            </h2>
            <a href="#/statut" className="text-[11.5px] text-tech hover:underline">
              Détail
            </a>
          </div>
          <div className="card p-4">
            <dl className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <dt className="mono-label">Sources OK</dt>
                <dd className="tnum mt-0.5 font-mono text-lg text-ok">{data.health.summary.ok}</dd>
              </div>
              <div>
                <dt className="mono-label">Sources en échec</dt>
                <dd className="tnum mt-0.5 font-mono text-lg text-warn">{data.health.summary.failed}</dd>
              </div>
              <div>
                <dt className="mono-label">Dernier snapshot</dt>
                <dd className="mt-0.5 text-[12px] text-fg">{relativeTime(data.meta.generated_at)}</dd>
              </div>
              <div>
                <dt className="mono-label">Mode</dt>
                <dd className="mt-0.5 text-[12px] text-fg">{mode === 'api' ? 'API live' : 'Statique (GitHub Pages / preview)'}</dd>
              </div>
            </dl>
            {derived.failedRuns.length > 0 && (
              <ul className="mt-4 space-y-1.5 border-t border-line pt-3">
                {derived.failedRuns.map((r) => (
                  <li key={r.id} className="text-[11px] leading-snug text-muted">
                    <span className="font-medium text-warn">{r.source}</span> — {r.error ?? `HTTP ${r.http_status ?? 'n.d.'}`}
                  </li>
                ))}
              </ul>
            )}
            {warnings.length > 0 && (
              <p className="mt-3 text-[11px] text-warn">{warnings.length} avertissement(s) de validation — voir #/statut.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
