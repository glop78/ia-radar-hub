/** Micro-graphique en barres (distribution réelle, pas de série inventée). */
export function Sparkline({
  values,
  labels,
  tone = 'var(--color-ok)',
  height = 34,
}: {
  values: number[];
  labels?: string[];
  tone?: string;
  height?: number;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex items-end gap-[3px]" style={{ height }} role="img" aria-label={labels ? `Distribution : ${labels.join(', ')}` : 'Distribution'}>
      {values.map((v, i) => (
        <div
          key={i}
          title={labels ? `${labels[i]} : ${v}` : String(v)}
          className="min-w-[4px] flex-1 rounded-sm transition-opacity hover:opacity-100"
          style={{
            height: `${Math.max(6, Math.round((v / max) * 100))}%`,
            background: tone,
            opacity: 0.35 + 0.65 * (v / max),
          }}
        />
      ))}
    </div>
  );
}
