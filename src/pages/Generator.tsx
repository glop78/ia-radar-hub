import { useEffect, useMemo, useState } from 'react';
import { BracketsCurly, Download, Info, ShieldCheck } from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import {
  buildAgentsMd,
  buildLiteLlmConfig,
  buildMemoryBank,
  buildRouterJson,
  candidateModels,
  defaultGeneratorOptions,
  type GeneratorOptions,
} from '@/lib/generator';
import { formatContext } from '@/lib/format';
import { CARD_LABELS, POLICY_LABELS } from '@/lib/labels';
import { datedFilename, downloadText } from '@/lib/opml';
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { CodeBlock } from '@/components/CodeBlock';
import { useToast } from '@/components/Toast';

type ArtifactTab = 'litellm' | 'router' | 'agents' | 'memory';

const TABS: Array<{ id: ArtifactTab; label: string }> = [
  { id: 'litellm', label: 'litellm_config.yaml' },
  { id: 'router', label: 'router.json' },
  { id: 'agents', label: 'AGENTS.md' },
  { id: 'memory', label: 'memory-bank/' },
];

export function Generator({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload } = useData();
  const qs = useQueryState(route, navigate);
  const toast = useToast();
  const [tab, setTab] = useState<ArtifactTab>('litellm');
  const [opts, setOpts] = useState<GeneratorOptions | null>(null);

  const tabParam = qs.get('tab') as ArtifactTab | '';
  useEffect(() => {
    if (tabParam && TABS.some((t) => t.id === tabParam)) setTab(tabParam);
  }, [tabParam]);

  useEffect(() => {
    if (!data || opts) return;
    const base = defaultGeneratorOptions(data.models);
    setOpts({
      ...base,
      primaryId: qs.get('primary') || base.primaryId,
      includeZdrOnly: qs.get('zdr') === '1',
      includeOllama: qs.get('ollama') !== '0',
      minContext: Number(qs.get('min_ctx')) || base.minContext,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const candidates = useMemo(() => (data && opts ? candidateModels(data.models, opts) : []), [data, opts?.includeZdrOnly, opts?.minContext]);
  const byId = useMemo(() => new Map((data?.models ?? []).map((m) => [m.id, m])), [data?.models]);

  const primary = opts ? byId.get(opts.primaryId) : undefined;
  const fallbacks = (opts?.fallbackIds ?? []).map((id) => byId.get(id)).filter(Boolean);

  const artifacts = useMemo(() => {
    if (!data || !opts) return null;
    const effective: GeneratorOptions = {
      ...opts,
      primaryId: primary ? primary.id : (candidates[0]?.id ?? ''),
      fallbackIds: (opts.fallbackIds ?? []).filter((id) => id !== (primary?.id ?? '') && byId.has(id)),
    };
    return {
      effective,
      litellm: buildLiteLlmConfig(data.models, effective),
      router: buildRouterJson(data.models, effective),
      agents: buildAgentsMd(data.models, effective),
      memory: buildMemoryBank(data.models, effective),
    };
  }, [data, opts, primary, candidates, byId]);

  function update(patch: Partial<GeneratorOptions>) {
    if (!opts) return;
    const next = { ...opts, ...patch };
    setOpts(next);
    qs.set({
      primary: next.primaryId,
      zdr: next.includeZdrOnly ? '1' : undefined,
      ollama: next.includeOllama ? undefined : '0',
      min_ctx: String(next.minContext),
    });
  }

  if (status === 'error' && !data) {
    return <EmptyState title="Générateur indisponible" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />;
  }
  if (!data || !opts || !artifacts) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const { effective } = artifacts;
  const selectedModels = [primary, ...fallbacks].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="M6 · Configs 1-clic"
        title="Générateur de configuration"
        description={
          <>
            Construit une cascade de modèles gratuits sans carte bancaire à partir du snapshot réel : configuration
            LiteLLM, JSON de routage, AGENTS.md et memory-bank. Les clés restent en variables d’environnement.
          </>
        }
      />

      <section className="card flex flex-wrap items-start gap-x-5 gap-y-1.5 px-4 py-3 text-[11.5px] leading-relaxed text-muted" aria-label="Glossaire">
        <span className="flex items-center gap-1.5 font-medium text-fg"><Info size={13} className="text-tech" /> En bref</span>
        <span><strong className="font-medium text-fg">ZDR</strong> : zéro rétention des données.</span>
        <span><strong className="font-medium text-fg">RPM / RPD</strong> : requêtes par minute / par jour.</span>
        <span><strong className="font-medium text-fg">Fallback Ollama</strong> : repli local hors-ligne si l’API échoue.</span>
        <span><strong className="font-medium text-fg">Sans CB</strong> : aucune carte bancaire requise.</span>
      </section>

      <section className="card p-4" aria-label="Contraintes">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <label className="block min-w-0">
            <span className="mono-label">Modèle primaire</span>
            <select
              className="input mt-1.5 w-full min-w-0 text-[12px]"
              title={primary ? `${primary.name} — ${primary.provider} (${formatContext(primary.context_tokens)})` : undefined}
              value={effective.primaryId}
              onChange={(e) => update({ primaryId: e.target.value, fallbackIds: effective.fallbackIds.filter((id) => id !== e.target.value) })}
            >
              {candidates.slice(0, 150).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} — {m.provider} ({formatContext(m.context_tokens)})
                </option>
              ))}
            </select>
            {primary && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                <Badge tone="ok">{CARD_LABELS[primary.card_requirement].label}</Badge>
                <Badge tone={POLICY_LABELS[primary.data_policy].tone}>{POLICY_LABELS[primary.data_policy].label}</Badge>
                <span className="tnum font-mono text-[10.5px] text-muted">score {primary.quality_score.toFixed(1)}</span>
              </span>
            )}
          </label>

          <label className="block min-w-0">
            <span className="mono-label">Repli 1</span>
            <select
              className="input mt-1.5 w-full min-w-0 text-[12px]"
              value={effective.fallbackIds[0] ?? ''}
              onChange={(e) => update({ fallbackIds: [e.target.value, effective.fallbackIds[1] ?? ''].filter(Boolean) })}
            >
              <option value="">Aucun</option>
              {candidates.filter((m) => m.id !== effective.primaryId).slice(0, 150).map((m) => (
                <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>
              ))}
            </select>
          </label>

          <label className="block min-w-0">
            <span className="mono-label">Repli 2</span>
            <select
              className="input mt-1.5 w-full min-w-0 text-[12px]"
              value={effective.fallbackIds[1] ?? ''}
              onChange={(e) => update({ fallbackIds: [effective.fallbackIds[0] ?? '', e.target.value].filter(Boolean) })}
            >
              <option value="">Aucun</option>
              {candidates
                .filter((m) => m.id !== effective.primaryId && m.id !== effective.fallbackIds[0])
                .slice(0, 150)
                .map((m) => (
                  <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>
                ))}
            </select>
          </label>

          <div className="space-y-2">
            <label className="block">
              <span className="mono-label">Contexte minimum</span>
              <select className="input mt-1.5 w-full min-w-0 text-[12px]" title="Taille minimale de contexte (en tokens) acceptée pour les modèles candidats" value={String(effective.minContext)} onChange={(e) => update({ minContext: Number(e.target.value) })}>
                <option value="0">Indifférent</option>
                <option value="32000">≥ 32 K</option>
                <option value="128000">≥ 128 K</option>
                <option value="200000">≥ 200 K</option>
                <option value="1000000">≥ 1 M</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px]" title="Ne garder que les offres à politique zéro rétention (zdr) ou sans entraînement (no_training)">
              <input type="checkbox" checked={effective.includeZdrOnly} onChange={(e) => update({ includeZdrOnly: e.target.checked })} />
              ZDR / sans entraînement uniquement
            </label>
            <label className="flex items-center gap-2 text-[12px]" title="Ajoute un modèle local Ollama en dernier recours hors-ligne (litellm_config.yaml)">
              <input type="checkbox" checked={effective.includeOllama} onChange={(e) => update({ includeOllama: e.target.checked })} />
              Repli local Ollama
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[11.5px] text-muted">
          <ShieldCheck size={13} className="text-ok" />
          {candidates.length} modèles éligibles (actifs, sans CB
          {effective.includeZdrOnly ? ', ZDR/sans entraînement' : ''}
          {effective.minContext > 0 ? `, ≥ ${formatContext(effective.minContext)}` : ''}).
          <span className="text-line">·</span>
          {selectedModels.length} sélectionné(s) :
          {selectedModels.map((m) => (
            <code key={m!.id} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-fg">{m!.id}</code>
          ))}
        </div>
      </section>

      <section aria-label="Artefacts générés">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip ${tab === t.id ? 'chip-active' : ''}`}
                onClick={() => {
                  setTab(t.id);
                  qs.set({ tab: t.id === 'litellm' ? undefined : t.id });
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab !== 'memory' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const map: Record<Exclude<ArtifactTab, 'memory'>, { name: string; content: string; mime: string }> = {
                    litellm: { name: datedFilename('litellm_config', 'yaml'), content: artifacts.litellm, mime: 'text/yaml;charset=utf-8' },
                    router: { name: datedFilename('ai-radar-router', 'json'), content: artifacts.router, mime: 'application/json' },
                    agents: { name: 'AGENTS.md', content: artifacts.agents, mime: 'text/markdown;charset=utf-8' },
                  };
                  const item = map[tab];
                  downloadText(item.name, item.content, item.mime);
                  toast.push(`${item.name} téléchargé`, 'ok');
                }}
              >
                <Download size={13} /> Télécharger
              </button>
            </div>
          )}
        </div>

        {tab === 'litellm' && (
          <div className="space-y-2">
            <CodeBlock code={artifacts.litellm} label="litellm_config.yaml" maxHeight="480px" />
            <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted">
              <Info size={12} className="mt-0.5 shrink-0" />
              Garde-fous inclus en commentaires : épingler le checkpoint DeepSeek V4.1 Flash 1214, renvoyer
              <code className="mx-1 font-mono text-fg">reasoning_content</code> en multi-tours, fenêtres off-peak hors
              01:00–04:00 et 06:00–10:00 UTC en semaine.
            </p>
          </div>
        )}

        {tab === 'router' && (
          <div className="space-y-2">
            <CodeBlock code={artifacts.router} label="router.json — compatible free-llm-proxy-router / OmniRoute" maxHeight="480px" />
            <p className="text-[11px] text-muted">
              Ordre de priorité = ordre de la cascade. Les clés sont référencées par nom de variable, jamais incluses.
            </p>
          </div>
        )}

        {tab === 'agents' && (
          <div className="space-y-2">
            <CodeBlock code={artifacts.agents} label={`AGENTS.md — ${artifacts.agents.split('\n').length} lignes (objectif < 100)`} maxHeight="480px" />
            <p className="text-[11px] text-muted">
              À déposer à la racine du dépôt avec le dossier <code className="font-mono text-fg">memory-bank/</code>.
            </p>
          </div>
        )}

        {tab === 'memory' && (
          <div className="space-y-3">
            {Object.entries(artifacts.memory).map(([name, content]) => (
              <div key={name}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="mono-label">{name}</span>
                  <button
                    type="button"
                    className="btn px-2 py-1 text-[11px]"
                    onClick={() => {
                      downloadText(name.split('/').pop() ?? 'memory.md', content, 'text/markdown;charset=utf-8');
                      toast.push(`${name} téléchargé`, 'ok');
                    }}
                  >
                    <Download size={12} /> Télécharger
                  </button>
                </div>
                <CodeBlock code={content} label={name} maxHeight="200px" />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card flex items-start gap-2.5 p-4 text-[11.5px] leading-relaxed text-muted">
        <BracketsCurly size={16} className="mt-0.5 shrink-0 text-tech" />
        <p>
          Le générateur ne contacte aucun service externe : tout est calculé localement à partir du snapshot validé Zod.
          Les quotas affichés proviennent uniquement des sources ; vérifiez-les avant un usage intensif et respectez les
          réponses HTTP 429 avec un backoff exponentiel.
        </p>
      </section>
    </div>
  );
}
