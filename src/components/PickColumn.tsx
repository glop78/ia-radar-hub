import type { ModelOffer } from '@/data/types';
import { formatContext } from '@/lib/format';

export function PickColumn({
  title,
  hint,
  models,
  onOpen,
}: {
  title: string;
  hint: string;
  models: ModelOffer[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[12.5px] font-semibold text-fg">{title}</h3>
        <span className="mono-label">{hint}</span>
      </div>
      <ol className="mt-2.5 space-y-1.5">
        {models.length === 0 && <li className="text-[11.5px] text-muted">Aucun modèle ne correspond aux critères.</li>}
        {models.map((m, i) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => onOpen(m.id)}
              className="group flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-2"
            >
              <span className="tnum font-mono text-[10px] text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-fg group-hover:text-ok">{m.name}</span>
                <span className="block truncate text-[10.5px] text-muted">
                  {m.provider} · {formatContext(m.context_tokens)}
                </span>
              </span>
              <span className="tnum font-mono text-[11px] text-ok">{m.quality_score.toFixed(0)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

