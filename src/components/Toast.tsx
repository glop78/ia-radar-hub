import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle, Info, Warning, XCircle, X } from '@phosphor-icons/react';

type ToastTone = 'ok' | 'info' | 'warn' | 'crit';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastApi {
  push: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_STYLES: Record<ToastTone, string> = {
  ok: 'border-[color-mix(in_oklch,var(--color-ok)_55%,var(--color-line))]',
  info: 'border-[color-mix(in_oklch,var(--color-tech)_55%,var(--color-line))]',
  warn: 'border-[color-mix(in_oklch,var(--color-warn)_55%,var(--color-line))]',
  crit: 'border-[color-mix(in_oklch,var(--color-crit)_55%,var(--color-line))]',
};

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'ok') return <CheckCircle size={16} weight="fill" className="text-ok shrink-0" />;
  if (tone === 'warn') return <Warning size={16} weight="fill" className="text-warn shrink-0" />;
  if (tone === 'crit') return <XCircle size={16} weight="fill" className="text-crit shrink-0" />;
  return <Info size={16} weight="fill" className="text-tech shrink-0" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      seq.current += 1;
      const id = seq.current;
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => remove(id), 3600);
    },
    [remove],
  );

  const api = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              role="status"
              className={`pointer-events-auto flex items-start gap-2 rounded-[var(--radius-card)] border bg-surface px-3 py-2.5 text-[12.5px] shadow-lg ${TONE_STYLES[t.tone]}`}
            >
              <ToneIcon tone={t.tone} />
              <span className="min-w-0 flex-1 break-words">{t.message}</span>
              <button
                type="button"
                aria-label="Fermer la notification"
                className="text-muted hover:text-fg"
                onClick={() => remove(t.id)}
              >
                <X size={13} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) return { push: () => undefined };
  return ctx;
}
