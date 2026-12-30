import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowsLeftRight, X } from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import { HARNESSES } from '@/lib/harnesses';
import { formatContext, formatNumber } from '@/lib/format';
import { CARD_LABELS, POLICY_LABELS } from '@/lib/labels';
import { setPrefs } from '@/lib/prefs';
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { BANDS, modelBand } from '@/lib/brief';
import { CompareGrid } from '@/components/CompareGrid';
import type { ModelOffer } from '@/data/types';

const AXIS = { fill: 'var(--color-muted)', fontSize: 10.5, fontFamily: 'var(--font-mono)' };

interface TooltipPayload {
  payload?: Record<string, unknown>;
}

function ScatterTip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload ?? {};
  return (
    <div className="card max-w-[260px] px-3 py-2 text-[11.5px] shadow-lg">
      <p className="truncate font-medium text-fg">{String(p.name ?? '')}</p>
      <p className="truncate font-mono text-[10.5px] text-muted">{String(p.provider ?? '')}</p>
      <p className="tnum mt-1 font-mono text-[11px] text-muted">
        score {Number(p.quality ?? 0).toFixed(1)} · contexte {formatContext(Number(p.ctx ?? 0))}
      </p>
    </div>
  );
}

function BarTip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload ?? {};
  return (
    <div className="card px-3 py-2 text-[11.5px] shadow-lg">
      <p className="text-fg">{String(p.name ?? '')}</p>
      <p className="tnum font-mono text-[11px] text-muted">{String(p.count ?? '')} offres</p>
    </div>
  );
}

export function Compare({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload } = useData();
  const qs = useQueryState(route, navigate);
  const [harnessStatus, setHarnessStatus] = useState('all');
  const [harnessQuery, setHarnessQuery] = useState('');

  const compareIds = useMemo(() => {
    const fromUrl = qs.get('compare');
    return fromUrl ? fromUrl.split(',').filter(Boolean).slice(0, 4) : [];
  }, [route.params]);

  const selected = useMemo(() => {
    if (!data) return [];
    return compareIds.map((id) => data.models.find((m) => m.id === id)).filter((m): m is ModelOffer => Boolean(m));
  }, [data, compareIds]);

  const charts = useMemo(() => {
    if (!data) return null;
    const scatter = data.models
      .filter((m) => (m.context_tokens ?? 0) > 0)
      .sort((a, b) => b.quality_score - a.quality_score)
      .slice(0, 420)
      .map((m) => ({
        name: m.name,
        provider: m.provider,
        quality: m.quality_score,
        ctx: m.context_tokens ?? 1000,
        band: modelBand(m),
      }));

    const providerCounts = new Map<string, number>();
    for (const m of data.models) providerCounts.set(m.provider, (providerCounts.get(m.provider) ?? 0) + 1);
    const providers = [...providerCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name: name.length > 22 ? `${name.slice(0, 21)}…` : name, count }));

    const bandCounts = BANDS.map((b) => ({
      name: b.label,
      value: data.models.filter((m) => modelBand(m) === b.id).length,
      tone: b.tone,
    }));
    const compat = data.providers.filter((p) => p.openai_compatible).length;
    return { scatter, providers, bandCounts, compat, providersTotal: data.providers.length };
  }, [data]);

  const harnesses = useMemo(() => {
    const q = harnessQuery.trim().toLowerCase();
    return HARNESSES.filter((h) => {
      if (harnessStatus !== 'all' && h.status !== harnessStatus) return false;
      if (q && !`${h.name} ${h.category} ${h.freeAccess} ${h.statusNote}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [harnessStatus, harnessQuery]);

  if (status === 'error' && !data) {
    return <EmptyState title="Comparateur indisponible" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />;
  }
  if (!data || !charts) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const toneColor: Record<string, string> = {
    ok: 'var(--color-ok)',
    tech: 'var(--color-tech)',
    warn: 'var(--color-warn)',
    crit: 'var(--color-crit)',
    muted: 'var(--color-muted)',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="M5 · Graphiques & harnais"
        title="Comparateur"
        description={
          <>
            Nuage qualité × contexte calculé sur les {formatNumber(charts.scatter.length)} meilleures offres du snapshot,
            répartition des fournisseurs et matrice des harnais IA actifs ou archivés fin 2026.
          </>
        }
      />

      {selected.length > 0 && (
        <section aria-label="Comparaison côte à côte">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="mono-label flex items-center gap-1.5">
              <ArrowsLeftRight size={13} /> Comparaison côte à côte ({selected.length}/4)
            </h2>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPrefs({ compare: [] });
                qs.set({ compare: undefined });
              }}
            >
              Vider la sélection
            </button>
          </div>
          <CompareGrid
            models={selected}
            onRemove={(id) => {
              const next = compareIds.filter((x) => x !== id);
              qs.set({ compare: next.join(',') || undefined });
            }}
          />
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card p-4" aria-label="Nuage qualité vs contexte">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="text-[13px] font-semibold">Qualité × Contexte</h2>
            <span className="mono-label">échelle log · 420 offres</span>
          </div>
          <div className="h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: -8 }}>
                <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="ctx"
                  scale="log"
                  domain={[8000, 2_000_000]}
                  ticks={[10_000, 32_000, 128_000, 512_000, 1_000_000]}
                  tickFormatter={(v: number) => formatContext(v)}
                  tick={AXIS}
                  stroke="var(--color-line)"
                  name="Contexte"
                />
                <YAxis type="number" dataKey="quality" domain={[0, 100]} tick={AXIS} stroke="var(--color-line)" name="Score" />
                <Tooltip content={<ScatterTip />} />
                <Scatter data={charts.scatter} fill="var(--color-ok)" fillOpacity={0.55} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Chaque point est une offre réelle (score heuristique 0–100, contexte en tokens). Les points proches du coin
            supérieur droit offrent le meilleur compromis capacité / contexte.
          </p>
        </section>

        <div className="grid gap-4">
          <section className="card p-4" aria-label="Top fournisseurs">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-semibold">Top 10 fournisseurs</h2>
              <span className="mono-label">offres gratuites</span>
            </div>
            <div className="h-[230px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.providers} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tick={AXIS} stroke="var(--color-line)" allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={160} interval={0} tick={{ ...AXIS, fontSize: 10 }} stroke="var(--color-line)" />
                  <Tooltip content={<BarTip />} cursor={{ fill: 'var(--color-surface-2)' }} />
                  <Bar dataKey="count" radius={[0, 3, 3, 0]} fill="var(--color-tech)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card p-4" aria-label="Répartition par condition de carte">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-semibold">Conditions de carte & compatibilité</h2>
              <span className="mono-label">
                {charts.compat}/{charts.providersTotal} providers compatibles OpenAI
              </span>
            </div>
            <div className="h-[180px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.bandCounts}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={72}
                    paddingAngle={2}
                    stroke="var(--color-bg)"
                    strokeWidth={2}
                  >
                    {charts.bandCounts.map((b) => (
                      <Cell key={b.name} fill={toneColor[b.tone] ?? 'var(--color-muted)'} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0]?.payload as { name?: string; value?: number } | undefined;
                      return (
                        <div className="card px-3 py-2 text-[11.5px]">
                          <p className="text-fg">{p?.name}</p>
                          <p className="tnum font-mono text-[11px] text-muted">{p?.value} offres</p>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-1 grid grid-cols-2 gap-1.5">
              {charts.bandCounts.map((b) => (
                <li key={b.name} className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: toneColor[b.tone] }} />
                  <span className="truncate">{b.name}</span>
                  <span className="tnum ml-auto font-mono text-fg">{b.value}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section aria-label="Matrice des harnais IA">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="mono-label">Matrice des harnais IA — fin 2026</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              className="input w-auto max-w-[200px] py-1 text-[12px]"
              type="search"
              placeholder="Filtrer les harnais…"
              value={harnessQuery}
              onChange={(e) => setHarnessQuery(e.target.value)}
              aria-label="Filtrer les harnais"
            />
            {[
              ['all', 'Tous'],
              ['active', 'Actifs'],
              ['archived', 'Archivés'],
              ['stagnant', 'Stagnants'],
            ].map(([v, label]) => (
              <button key={v} type="button" className={`chip ${harnessStatus === v ? 'chip-active' : ''}`} onClick={() => setHarnessStatus(v!)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="card overflow-hidden">
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-surface-2/60">
                  {['Harnais', 'Type', 'Statut', 'Accès gratuit / BYOK', 'Note de statut', 'Source'].map((h) => (
                    <th key={h} className="mono-label px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {harnesses.map((h) => (
                  <tr key={h.name} data-kbd-item className="border-b border-line/60 hover:bg-surface-2/50 data-[kbd-active=true]:bg-surface-2">
                    <td className="px-3 py-2 text-[12.5px] font-medium text-fg">{h.name}</td>
                    <td className="px-3 py-2 text-[11.5px] text-muted">{h.category}</td>
                    <td className="px-3 py-2">
                      <Badge tone={h.status === 'active' ? 'ok' : h.status === 'archived' ? 'crit' : 'warn'}>
                        {h.status === 'active' ? 'Actif' : h.status === 'archived' ? 'Archivé' : 'Stagnant'}
                      </Badge>
                    </td>
                    <td className="max-w-[280px] px-3 py-2 text-[11.5px] leading-snug text-muted">{h.freeAccess}</td>
                    <td className="max-w-[220px] px-3 py-2 text-[11.5px] leading-snug text-muted">{h.statusNote}</td>
                    <td className="px-3 py-2">
                      <a href={h.url} target="_blank" rel="noopener noreferrer" className="font-mono text-[10.5px] text-tech hover:underline">
                        ouvrir
                      </a>
                    </td>
                  </tr>
                ))}
                {harnesses.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[12px] text-muted">Aucun harnais ne correspond au filtre.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Sources : dépôts GitHub suivis par le pipeline et annonces de fin de support documentées dans le registre des
          sources. Les statuts « archivé » et « stagnant » reflètent les décisions publiques connues fin 2026.
        </p>
      </section>
    </div>
  );
}
