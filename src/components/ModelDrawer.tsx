import { useEffect, useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  Check,
  Clock,
  Coins,
  Gauge,
  Plus,
  ShieldCheck,
  Warning,
} from '@phosphor-icons/react';
import type { ModelOffer } from '@/data/types';
import { Drawer } from './Drawer';
import { Badge, CopyButton } from './ui';
import { CodeBlock } from './CodeBlock';
import { formatContext, formatDate, parseLimits, scoreTone } from '@/lib/format';
import { buildSnippets } from '@/lib/snippets';
import {
  CARD_LABELS,
  EEA_LABELS,
  POLICY_LABELS,
  STATUS_LABELS,
  TIER_LABELS,
  modelPitfalls,
} from '@/lib/labels';

const SCORE_CLASS: Record<string, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
  muted: 'text-muted',
};

export function ModelDrawer({
  model,
  onClose,
  compareIds,
  onToggleCompare,
  onOpenCompare,
}: {
  model: ModelOffer | null;
  onClose: () => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onOpenCompare?: () => void;
}) {
  const [tab, setTab] = useState('curl');
  useEffect(() => {
    setTab('curl');
  }, [model?.id]);

  const snippets = useMemo(() => (model ? buildSnippets(model) : []), [model]);
  const limits = useMemo(() => (model ? parseLimits(model.rate_limit, model.daily_limit) : null), [model]);

  if (!model) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;

  const inCompare = compareIds.includes(model.id);
  const pitfalls = modelPitfalls(model);
  const activeSnippet = snippets.find((s) => s.id === tab) ?? snippets[0];

  return (
    <Drawer
      open
      onClose={onClose}
      title={model.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          <span>{model.provider}</span>
          <span className="text-line">·</span>
          <code className="font-mono text-[11px] text-tech">{model.id}</code>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={CARD_LABELS[model.card_requirement].tone}>{CARD_LABELS[model.card_requirement].label}</Badge>
            <Badge tone={POLICY_LABELS[model.data_policy].tone}>{POLICY_LABELS[model.data_policy].label}</Badge>
            <Badge tone={STATUS_LABELS[model.status].tone}>{STATUS_LABELS[model.status].label}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <CopyButton text={model.id} label="Copier l’ID" />
            <button
              type="button"
              className={`btn ${inCompare ? 'btn-primary' : ''}`}
              onClick={() => onToggleCompare(model.id)}
            >
              {inCompare ? <Check size={13} /> : <Plus size={13} />}
              {inCompare ? 'Dans le comparateur' : 'Comparer'}
            </button>
            {compareIds.length > 1 && onOpenCompare && (
              <button type="button" className="btn" onClick={onOpenCompare}>
                Ouvrir ({compareIds.length})
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-4">
          <div className="bg-surface px-3 py-2.5">
            <p className="mono-label">Score qualité</p>
            <p className={`tnum font-display mt-1 text-xl font-semibold ${SCORE_CLASS[scoreTone(model.quality_score)]}`}>
              {model.quality_score.toFixed(1)}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted">heuristique 0–100</p>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <p className="mono-label">Contexte</p>
            <p className="tnum font-display mt-1 text-xl font-semibold">{formatContext(model.context_tokens)}</p>
            <p className="mt-0.5 text-[10.5px] text-muted">sortie max {formatContext(model.max_output)}</p>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <p className="mono-label">Tarif</p>
            <p className="tnum font-display mt-1 text-xl font-semibold text-ok">0 €</p>
            <p className="mt-0.5 text-[10.5px] text-muted">
              {model.pricing.prompt_per_mtok} / {model.pricing.completion_per_mtok} $/M
            </p>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <p className="mono-label">Capacités</p>
            <p className="mt-1 flex flex-wrap gap-1 text-[10.5px]">
              {model.tools && <span className="rounded bg-surface-2 px-1.5 py-0.5">Tools</span>}
              {model.vision && <span className="rounded bg-surface-2 px-1.5 py-0.5">Vision</span>}
              {model.reasoning && <span className="rounded bg-surface-2 px-1.5 py-0.5">Reasoning</span>}
              {model.structured_output && <span className="rounded bg-surface-2 px-1.5 py-0.5">JSON</span>}
              {!model.tools && !model.vision && !model.reasoning && !model.structured_output && (
                <span className="text-muted">Texte seul</span>
              )}
            </p>
          </div>
        </section>

        <section>
          <h3 className="mono-label mb-2 flex items-center gap-1.5">
            <Gauge size={13} /> Quotas publiés
          </h3>
          <div className="card grid grid-cols-2 gap-3 px-4 py-3 sm:grid-cols-5">
            {[
              ['RPM', limits?.rpm],
              ['RPD', limits?.rpd],
              ['TPM', limits?.tpm],
              ['TPD', limits?.tpd],
              ['Réinitialisation', limits?.reset],
            ].map(([label, val]) => (
              <div key={String(label)}>
                <p className="mono-label">{label}</p>
                <p className="tnum mt-0.5 font-mono text-[12.5px]">{val ?? '—'}</p>
              </div>
            ))}
          </div>
          {limits?.raw.length ? (
            <p className="mt-2 font-mono text-[11px] text-muted">Brut source : {limits.raw.join(' · ')}</p>
          ) : (
            <p className="mt-2 text-[11.5px] text-muted">Aucune limite chiffrée publiée dans la source : plafonnez côté client.</p>
          )}
        </section>

        <section>
          <h3 className="mono-label mb-2 flex items-center gap-1.5">
            <Warning size={13} /> Pièges à connaître
          </h3>
          <ul className="space-y-1.5">
            {pitfalls.map((p) => (
              <li key={p} className="flex gap-2 text-[12.5px] leading-relaxed text-fg">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-warn" aria-hidden="true" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mono-label mb-2 flex items-center gap-1.5">
            <ShieldCheck size={13} /> Provenance vérifiable
          </h3>
          <div className="card space-y-2 px-4 py-3 text-[12px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={TIER_LABELS[model.verification_tier].tone}>{TIER_LABELS[model.verification_tier].label}</Badge>
              <Badge tone={EEA_LABELS[model.eea_status].tone}>{EEA_LABELS[model.eea_status].label}</Badge>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                <Clock size={12} /> vérifié {formatDate(model.checked_at)}
              </span>
            </div>
            <p className="break-words text-muted">
              <span className="mono-label mr-1">Preuve</span>
              {model.evidence_excerpt || '—'}
            </p>
            <a
              href={model.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 break-all font-mono text-[11px] text-tech hover:underline"
            >
              {model.source_url} <ArrowSquareOut size={11} className="shrink-0" />
            </a>
          </div>
        </section>

        <section>
          <h3 className="mono-label mb-2 flex items-center gap-1.5">
            <Coins size={13} /> Snippets prêts à l’emploi
          </h3>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {snippets.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`chip ${tab === s.id ? 'chip-active' : ''}`}
                onClick={() => setTab(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          {activeSnippet && (
            <>
              <CodeBlock code={activeSnippet.code} label={`${activeSnippet.label} — ${activeSnippet.hint}`} />
              <p className="mt-2 text-[11px] text-muted">
                Variable d’environnement attendue :{' '}
                <code className="font-mono text-fg">{`${model.provider_slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`}</code>
                . Ne committez jamais de clé.
              </p>
            </>
          )}
        </section>

        <section>
          <h3 className="mono-label mb-2">Métadonnées</h3>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[12px] sm:grid-cols-2">
            {[
              ['Slug', model.slug],
              ['Fournisseur', model.provider],
              ['Base URL', model.base_url ?? 'non publiée'],
              ['Tags', model.tags.join(', ') || '—'],
              ['Première vue', formatDate(model.first_seen)],
              ['Dernier changement', formatDate(model.last_changed)],
              ['Crédits', model.credits ?? '—'],
              ['Expiration', model.expires_at ? formatDate(model.expires_at) : 'aucune'],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-3 border-b border-line/60 py-1">
                <dt className="shrink-0 text-muted">{k}</dt>
                <dd className="min-w-0 break-words text-right font-mono text-[11px]">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Drawer>
  );
}
