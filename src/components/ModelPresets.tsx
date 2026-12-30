import { Funnel } from '@phosphor-icons/react';
import { PRESETS, type PresetId } from '@/lib/presets';

export function ModelPresets({
  active,
  onToggle,
}: {
  active: string | null;
  onToggle: (id: PresetId) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Préréglages rapides">
      <span className="mono-label mr-1 flex items-center gap-1">
        <Funnel size={11} /> Préréglages
      </span>
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`chip ${active === p.id ? 'chip-active' : ''}`}
          title={p.hint}
          aria-pressed={active === p.id}
          onClick={() => onToggle(p.id)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
