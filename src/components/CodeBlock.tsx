import { CopyButton } from './ui';

/**
 * Bloc de code avec retour à la ligne forcé (aucun débordement horizontal,
 * y compris sur mobile) et copie 1-clic.
 */
export function CodeBlock({
  code,
  language,
  label,
  className = '',
  maxHeight,
}: {
  code: string;
  language?: string;
  label?: string;
  className?: string;
  maxHeight?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-[var(--radius-card)] border border-line bg-bg ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5">
        <span className="mono-label truncate">{label ?? language ?? 'code'}</span>
        <CopyButton text={code} compact label={`Copier ${label ?? language ?? 'le code'}`} />
      </div>
      <pre
        className="code-wrap scroll-thin overflow-y-auto px-3 py-3 text-fg"
        style={maxHeight ? { maxHeight } : undefined}
        tabIndex={0}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
