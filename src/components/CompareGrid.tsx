import { X } from '@phosphor-icons/react';
import type { ModelOffer } from '@/data/types';
import { formatContext } from '@/lib/format';
import { CARD_LABELS, POLICY_LABELS } from '@/lib/labels';

export function CompareGrid({ models, onRemove }: { models: ModelOffer[]; onRemove: (id: string) => void }) {
  const rows: Array<[string, (m: ModelOffer) => string]> = [
    ['Provider', (m) => m.provider],
    ['Contexte', (m) => formatContext(m.context_tokens)],
    ['Sortie max', (m) => formatContext(m.max_output)],
    ['Score', (m) => m.quality_score.toFixed(1)],
    ['Outils', (m) => (m.tools ? 'oui' : 'non')],
    ['Vision', (m) => (m.vision ? 'oui' : 'non')],
    ['Raisonnement', (m) => (m.reasoning ? 'oui' : 'non')],
    ['JSON structuré', (m) => (m.structured_output ? 'oui' : 'non')],
    ['Carte bancaire', (m) => CARD_LABELS[m.card_requirement].label],
    ['Politique données', (m) => POLICY_LABELS[m.data_policy].label],
    ['Quota', (m) => m.rate_limit ?? m.daily_limit ?? '—'],
    ['Statut', (m) => m.status],
    ['Base URL', (m) => m.base_url ?? '—'],
  ];
  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line bg-surface-2/60">
              <th className="mono-label px-3 py-2">Critère</th>
              {models.map((m) => (
                <th key={m.id} className="px-3 py-2 align-top">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-fg">{m.name}</p>
                      <p className="truncate font-mono text-[10px] text-muted">{m.id}</p>
                    </div>
                    <button type="button" className="btn btn-ghost px-1 py-0.5" onClick={() => onRemove(m.id)} aria-label={`Retirer ${m.name}`}>
                      <X size={12} />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, fn]) => (
              <tr key={label} className="border-b border-line/60">
                <th className="whitespace-nowrap px-3 py-1.5 text-left text-[11px] font-normal text-muted">{label}</th>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-1.5 font-mono text-[11.5px] text-fg">
                    {fn(m)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

