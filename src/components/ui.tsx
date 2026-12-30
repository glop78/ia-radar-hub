import { useState, type ReactNode } from 'react';
import { Check, Copy } from '@phosphor-icons/react';
import { useToast } from './Toast';

export type Tone = 'ok' | 'warn' | 'crit' | 'tech' | 'muted';

const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
  tech: 'text-tech',
  muted: 'text-muted',
};

const TONE_BG: Record<Tone, string> = {
  ok: 'bg-[color-mix(in_oklch,var(--color-ok)_12%,transparent)] border-[color-mix(in_oklch,var(--color-ok)_35%,var(--color-line))]',
  warn: 'bg-[color-mix(in_oklch,var(--color-warn)_12%,transparent)] border-[color-mix(in_oklch,var(--color-warn)_35%,var(--color-line))]',
  crit: 'bg-[color-mix(in_oklch,var(--color-crit)_12%,transparent)] border-[color-mix(in_oklch,var(--color-crit)_35%,var(--color-line))]',
  tech: 'bg-[color-mix(in_oklch,var(--color-tech)_12%,transparent)] border-[color-mix(in_oklch,var(--color-tech)_35%,var(--color-line))]',
  muted: 'bg-surface-2 border-line',
};

export function toneText(tone: Tone): string {
  return TONE_TEXT[tone];
}

export function Badge({
  tone = 'muted',
  children,
  dot = false,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-tight ${TONE_BG[tone]} ${TONE_TEXT[tone]}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function CopyButton({
  text,
  label = 'Copier',
  compact = false,
  className = '',
  toastMessage,
}: {
  text: string;
  label?: string;
  compact?: boolean;
  className?: string;
  toastMessage?: string;
}) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopied(true);
      toast.push(toastMessage ?? 'Copié dans le presse-papiers', 'ok');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.push('Copie impossible (permissions du navigateur)', 'warn');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={`btn ${compact ? 'px-2 py-1' : ''} ${className}`}
      aria-label={label}
      title={label}
    >
      {copied ? <Check size={13} weight="bold" className="text-ok" /> : <Copy size={13} />}
      {!compact && <span>{copied ? 'Copié' : label}</span>}
    </button>
  );
}

export function PageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="mono-label">{kicker}</p>
        <h1 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-fg md:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = 'muted',
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div>
      <p className="mono-label">{label}</p>
      <p className={`tnum font-display mt-1.5 text-2xl font-semibold leading-none ${TONE_TEXT[tone]}`}>{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-snug text-muted">{sub}</p>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-surface-2 ${className}`} aria-hidden="true" />;
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <p className="text-sm font-medium text-fg">{title}</p>
      {hint && <p className="max-w-md text-[12.5px] text-muted">{hint}</p>}
      {action}
    </div>
  );
}

export function FilterBar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-center gap-2 ${className}`}>{children}</div>;
}

export function Divider({ label }: { label?: string }) {
  if (!label) return <div className="h-px w-full bg-line" />;
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="h-px flex-1 bg-line" />
      <span className="mono-label">{label}</span>
      <div className="h-px flex-1 bg-line" />
    </div>
  );
}
