import { ArrowsLeftRight, Check, Plus } from '@phosphor-icons/react';
import type { ModelOffer } from '@/data/types';
import { Badge } from './ui';
import { formatContext, parseLimits, scoreTone } from '@/lib/format';
import { CARD_LABELS, POLICY_LABELS, STATUS_LABELS } from '@/lib/labels';

const SCORE_CLASS: Record<string, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
  muted: 'text-muted',
};

export function ModelCard({
  m,
  onOpen,
  compareIds,
  onCompare,
  favorite,
  onFavorite,
}: {
  m: ModelOffer;
  onOpen: () => void;
  compareIds: string[];
  onCompare: () => void;
  favorite: boolean;
  onFavorite: () => void;
}) {
  const inCompare = compareIds.includes(m.id);
  const card = CARD_LABELS[m.card_requirement];
  const policy = POLICY_LABELS[m.data_policy];
  const status = STATUS_LABELS[m.status];
  const limits = parseLimits(m.rate_limit, m.daily_limit);

  return (
    <article data-kbd-item className="card card-hover flex min-w-0 flex-col p-3.5 data-[kbd-active=true]:border-ok">
      <div className="flex items-start justify-between gap-2">
        <span className="mono-label min-w-0 flex-1 truncate">{m.provider}</span>
        <div className="flex shrink-0 gap-1">
          {m.status !== 'active' && <Badge tone={status.tone}>{status.label}</Badge>}
          <Badge tone={card.tone}>{card.label}</Badge>
        </div>
      </div>
      <button type="button" className="mt-1.5 w-full min-w-0 text-left" onClick={onOpen}>
        <h3 className="line-clamp-2 text-[13px] font-medium leading-snug text-fg hover:text-ok">{m.name}</h3>
        <p className="mt-1 truncate font-mono text-[11px] text-fg/65">{m.id}</p>
      </button>

      <div className="mt-3 grid grid-cols-3 gap-2 border-y border-line/70 py-2">
        <div>
          <p className="mono-label">Contexte</p>
          <p className="tnum mt-0.5 font-mono text-[12.5px]">{formatContext(m.context_tokens)}</p>
        </div>
        <div>
          <p className="mono-label">Score</p>
          <p className={`tnum mt-0.5 font-mono text-[12.5px] ${SCORE_CLASS[scoreTone(m.quality_score)]}`}>
            {m.quality_score.toFixed(1)}
          </p>
        </div>
        <div>
          <p className="mono-label">Quota</p>
          <p className="tnum mt-0.5 truncate font-mono text-[11.5px] text-fg/80" title={m.rate_limit ?? undefined}>
            {limits.rpm ?? limits.rpd ?? '—'}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[11px]">
        {m.tools && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-tech">tools</span>}
        {m.vision && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-tech">vision</span>}
        {m.reasoning && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-tech">raisonnement</span>}
        {m.structured_output && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-muted">JSON</span>}
        {m.tags.includes('topup_10') && (
          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-warn" title="Palier 10 $ optionnel (dépôt unique) pour étendre le quota OpenRouter — l’offre de base reste sans carte">
            Palier 10 $ opt.
          </span>
        )}
        <Badge tone={policy.tone}>{policy.label}</Badge>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          className={`btn px-2 py-1 text-[11px] ${favorite ? 'btn-primary' : ''}`}
          onClick={onFavorite}
          aria-label={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          title={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        >
          {favorite ? <Check size={12} /> : <Plus size={12} />}
          {favorite ? 'Favori' : 'Favori'}
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`btn px-2 py-1 text-[11px] ${inCompare ? 'btn-primary' : ''}`}
            onClick={onCompare}
            title="Ajouter au comparateur (max 4)"
          >
            {inCompare ? <Check size={12} /> : <ArrowsLeftRight size={12} />}
            {inCompare ? 'Comparé' : 'Comparer'}
          </button>
          <button type="button" className="btn px-2 py-1 text-[11px]" onClick={onOpen}>
            Détail
          </button>
        </div>
      </div>
    </article>
  );
}

