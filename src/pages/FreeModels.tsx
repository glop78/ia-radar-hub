import { useEffect, useMemo, useState } from 'react';
import {
  ArrowsLeftRight,
  Funnel,
  SquaresFour,
  Table,
  X,
} from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import { BANDS, bandMeta, modelBand, isFreeNoCard, type BandId } from '@/lib/brief';
import { formatNumber } from '@/lib/format';
import { toggleCompare, getPrefs, subscribePrefs, toggleInList } from '@/lib/prefs';
import { matchesPreset, type PresetId } from '@/lib/presets';
import { useSyncExternalStore } from 'react';
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { ModelsTable } from '@/components/ModelsTable';
import { ModelDrawer } from '@/components/ModelDrawer';
import { ModelCard } from '@/components/ModelCard';
import { ModelPresets } from '@/components/ModelPresets';
import { useToast } from '@/components/Toast';
import type { ModelOffer } from '@/data/types';

const CTX_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Contexte : tous' },
  { value: '32000', label: '≥ 32 K' },
  { value: '128000', label: '≥ 128 K' },
  { value: '200000', label: '≥ 200 K' },
  { value: '1000000', label: '≥ 1 M' },
];

const SORTS: Array<{ value: string; label: string }> = [
  { value: 'quality', label: 'Score décroissant' },
  { value: 'context', label: 'Contexte décroissant' },
  { value: 'name', label: 'Nom A→Z' },
  { value: 'recent', label: 'Vérification récente' },
];

export function FreeModels({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload } = useData();
  const qs = useQueryState(route, navigate);
  const toast = useToast();
  const prefs = useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);

  const view = qs.get('view', 'cards');
  const band = qs.get('band');
  const preset = qs.get('preset');
  const q = qs.get('q');
  const tools = qs.get('tools') === '1';
  const vision = qs.get('vision') === '1';
  const reasoning = qs.get('reasoning') === '1';
  const noCard = qs.get('no_card') === '1';
  const zdr = qs.get('zdr') === '1';
  const eea = qs.get('eea') === '1';
  const compat = qs.get('compat') === '1';
  const minCtx = qs.get('min_ctx');
  const provider = qs.get('provider');
  const tier = qs.get('tier');
  const sort = qs.get('sort', 'quality');
  const openId = qs.get('open');

  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => qs.set({ q: search || undefined }), 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const providerMap = useMemo(() => {
    const map = new Map<string, { openai_compatible: boolean }>();
    for (const p of data?.providers ?? []) map.set(p.slug, { openai_compatible: p.openai_compatible });
    return map;
  }, [data?.providers]);

  const providerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of data?.models ?? []) counts.set(m.provider, (counts.get(m.provider) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
  }, [data?.models]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const query = q.trim().toLowerCase();
    const min = Number(minCtx) || 0;
    const list = data.models.filter((m) => {
      if (query && !`${m.name} ${m.id} ${m.provider} ${m.tags.join(' ')}`.toLowerCase().includes(query)) return false;
      if (band && modelBand(m) !== band) return false;
      if (!matchesPreset(m, preset)) return false;
      if (tools && !m.tools) return false;
      if (vision && !m.vision) return false;
      if (reasoning && !m.reasoning) return false;
      if (noCard && !isFreeNoCard(m)) return false;
      if (zdr && m.data_policy !== 'zdr' && m.data_policy !== 'no_training') return false;
      if (eea && m.eea_status !== 'ok') return false;
      if (compat && !providerMap.get(m.provider_slug)?.openai_compatible) return false;
      if (min > 0 && (m.context_tokens ?? 0) < min) return false;
      if (provider && m.provider !== provider) return false;
      if (tier && m.verification_tier !== tier) return false;
      return true;
    });
    const sorters: Record<string, (a: ModelOffer, b: ModelOffer) => number> = {
      quality: (a, b) => b.quality_score - a.quality_score,
      context: (a, b) => (b.context_tokens ?? 0) - (a.context_tokens ?? 0),
      name: (a, b) => a.name.localeCompare(b.name),
      recent: (a, b) => String(b.checked_at).localeCompare(String(a.checked_at)),
    };
    return [...list].sort(sorters[sort] ?? sorters.quality!);
  }, [data, q, band, preset, tools, vision, reasoning, noCard, zdr, eea, compat, minCtx, provider, tier, sort, providerMap]);

  const grouped = useMemo(() => {
    const map = new Map<BandId, ModelOffer[]>();
    for (const m of filtered) {
      const b = modelBand(m);
      const arr = map.get(b) ?? [];
      arr.push(m);
      map.set(b, arr);
    }
    return map;
  }, [filtered]);

  const activeFacets = [tools, vision, reasoning, noCard, zdr, eea, compat, preset].filter(Boolean).length + (minCtx ? 1 : 0) + (provider ? 1 : 0) + (tier ? 1 : 0) + (band ? 1 : 0);

  const openModel = (id: string) => qs.set({ open: id });
  const closeModel = () => qs.set({ open: undefined });
  const current = data?.models.find((m) => m.id === openId) ?? null;

  const onCompare = (id: string) => {
    const wasIn = prefs.compare.includes(id);
    const res = toggleCompare(id);
    if (!res.ok) toast.push(res.reason ?? 'Comparateur plein', 'warn');
    else toast.push(wasIn ? 'Retiré du comparateur' : 'Ajouté au comparateur', 'ok');
  };

  if (status === 'error' && !data) {
    return (
      <EmptyState
        title="Modèles indisponibles"
        hint={error ?? 'Erreur de chargement.'}
        action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>}
      />
    );
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-16 w-full" />
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="M2 · Explorateur de gratuités"
        title="Gratuits & quotas"
        description={
          <>
            {formatNumber(data.models.length)} offres issues de {data.meta.counts.providers} fournisseurs. Chaque fiche
            indique sa source, sa date de vérification et sa condition de carte bancaire. Filtres partageables par URL.
          </>
        }
        actions={
          <div className="flex items-center gap-1 rounded-md border border-line p-0.5">
            <button
              type="button"
              className={`btn ${view === 'cards' ? 'btn-primary' : 'btn-ghost'} px-2 py-1`}
              onClick={() => qs.set({ view: undefined })}
            >
              <SquaresFour size={14} /> Cartes
            </button>
            <button
              type="button"
              className={`btn ${view === 'table' ? 'btn-primary' : 'btn-ghost'} px-2 py-1`}
              onClick={() => qs.set({ view: 'table' })}
            >
              <Table size={14} /> Tableau
            </button>
          </div>
        }
      />

      <div className="card p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <input
            className="input lg:max-w-xs"
            type="search"
            placeholder="Rechercher un modèle, un provider, un tag…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Rechercher un modèle"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={`chip ${noCard ? 'chip-active' : ''}`} onClick={() => qs.set({ no_card: noCard ? undefined : '1' })}>
              Sans CB
            </button>
            <button type="button" className={`chip ${zdr ? 'chip-active' : ''}`} onClick={() => qs.set({ zdr: zdr ? undefined : '1' })} title="Politique ZDR ou sans entraînement">
              ZDR / sans entraînement
            </button>
            <button type="button" className={`chip ${eea ? 'chip-active' : ''}`} onClick={() => qs.set({ eea: eea ? undefined : '1' })} title="Statut EEE documenté comme compatible (ok uniquement ; personal_only et unknown exclus)">
              EEE-RGPD
            </button>
            <button type="button" className={`chip ${tools ? 'chip-active' : ''}`} onClick={() => qs.set({ tools: tools ? undefined : '1' })}>
              Tools
            </button>
            <button type="button" className={`chip ${vision ? 'chip-active' : ''}`} onClick={() => qs.set({ vision: vision ? undefined : '1' })}>
              Vision
            </button>
            <button type="button" className={`chip ${reasoning ? 'chip-active' : ''}`} onClick={() => qs.set({ reasoning: reasoning ? undefined : '1' })}>
              Reasoning
            </button>
            <button type="button" className={`chip ${compat ? 'chip-active' : ''}`} onClick={() => qs.set({ compat: compat ? undefined : '1' })} title="Provider compatible OpenAI">
              Compat OpenAI
            </button>
          </div>
        </div>
        <div className="mt-2.5 border-t border-line/70 pt-2.5">
          <ModelPresets active={preset} onToggle={(id: PresetId) => qs.set({ preset: preset === id ? undefined : id })} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Funnel size={13} className="text-muted" />
          <select className="input w-auto py-1 text-[12px]" value={minCtx} onChange={(e) => qs.set({ min_ctx: e.target.value || undefined })} aria-label="Contexte minimum">
            {CTX_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select className="input w-auto max-w-[220px] py-1 text-[12px]" value={provider} onChange={(e) => qs.set({ provider: e.target.value || undefined })} aria-label="Provider">
            <option value="">Tous les providers</option>
            {providerOptions.map(([name, count]) => (
              <option key={name} value={name}>{name} ({count})</option>
            ))}
          </select>
          <select className="input w-auto py-1 text-[12px]" value={tier} onChange={(e) => qs.set({ tier: e.target.value || undefined })} aria-label="Niveau de vérification">
            <option value="">Vérification : tous</option>
            <option value="verified_api">API vérifiée</option>
            <option value="official_rss">RSS officiel</option>
            <option value="community_feed">Flux communautaire</option>
            <option value="local_probe">Sonde locale</option>
          </select>
          <select className="input w-auto py-1 text-[12px]" value={sort} onChange={(e) => qs.set({ sort: e.target.value === 'quality' ? undefined : e.target.value })} aria-label="Tri">
            {SORTS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <span className="tnum ml-auto font-mono text-[11px] text-muted">
            {formatNumber(filtered.length)} / {formatNumber(data.models.length)} modèles
            {activeFacets > 0 && ` · ${activeFacets} filtre(s)`}
          </span>
          {activeFacets > 0 && (
            <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => { qs.set({ band: undefined, q: undefined, tools: undefined, vision: undefined, reasoning: undefined, no_card: undefined, zdr: undefined, eea: undefined, compat: undefined, min_ctx: undefined, provider: undefined, tier: undefined, preset: undefined }); setSearch(''); }}>
              <X size={11} /> Réinitialiser
            </button>
          )}
        </div>
      </div>

      {view === 'table' ? (
        <ModelsTable models={filtered} onOpen={openModel} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun modèle ne correspond"
          hint="Élargissez les filtres. Le filtre EEE-RGPD ne retient que les statuts « ok » documentés (OVHcloud UE, 3 modèles Cloudflare ZDR) ; toutes les autres offres restent honnêtement « EEE non vérifié »."
          action={<button type="button" className="btn btn-primary mt-2" onClick={() => qs.reset()}>Réinitialiser les filtres</button>}
        />
      ) : (
        <div className="space-y-6">
          {BANDS.filter((b) => !band || b.id === band).map((b) => {
            const list = grouped.get(b.id) ?? [];
            if (list.length === 0 && band !== b.id) return null;
            return (
              <section key={b.id} aria-label={b.label}>
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => qs.set({ band: band === b.id ? undefined : b.id })}
                    className={`chip ${band === b.id ? 'chip-active' : ''}`}
                  >
                    <Badge tone={b.tone}>{b.label}</Badge>
                    <span className="tnum font-mono">{list.length}</span>
                  </button>
                  <span className="text-[11px] text-muted">{b.note}</span>
                </div>
                {list.length === 0 ? (
                  <div className="card px-4 py-5 text-[12px] text-muted">Aucune offre dans cette catégorie pour les filtres actifs.</div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {list.slice(0, 60).map((m) => (
                      <ModelCard
                        key={m.id}
                        m={m}
                        onOpen={() => openModel(m.id)}
                        compareIds={prefs.compare}
                        onCompare={() => onCompare(m.id)}
                        favorite={prefs.favorites.includes(m.id)}
                        onFavorite={() => toggleInList('favorites', m.id)}
                      />
                    ))}
                  </div>
                )}
                {list.length > 60 && (
                  <p className="mt-2 text-[11px] text-muted">
                    {list.length - 60} offres supplémentaires dans cette catégorie — affinez les filtres ou passez en vue Tableau.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {prefs.compare.length > 0 && (
        <div className="sticky bottom-3 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 shadow-lg">
          <span className="mono-label">Comparateur ({prefs.compare.length}/4)</span>
          {prefs.compare.map((id) => (
            <span key={id} className="max-w-[180px] truncate rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10.5px]">
              {id}
            </span>
          ))}
          <a className="btn btn-primary px-2.5 py-1 text-[11px]" href={`#/comparateur?compare=${encodeURIComponent(prefs.compare.join(','))}`}>
            Comparer <ArrowsLeftRight size={12} />
          </a>
          <button type="button" className="btn btn-ghost px-1.5 py-1" onClick={() => toggleCompare(prefs.compare[0]!)} aria-label="Retirer le premier modèle">
            <X size={12} />
          </button>
        </div>
      )}

      <ModelDrawer
        model={current}
        onClose={closeModel}
        compareIds={prefs.compare}
        onToggleCompare={onCompare}
        onOpenCompare={() => { closeModel(); window.location.hash = `#/comparateur?compare=${encodeURIComponent(prefs.compare.join(','))}`; }}
      />
    </div>
  );
}
