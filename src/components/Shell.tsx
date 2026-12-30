import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  BracketsCurly,
  ChartScatter,
  Heartbeat,
  House,
  Lightbulb,
  List,
  Moon,
  Newspaper,
  Question,
  SquaresFour,
  Sun,
  X,
} from '@phosphor-icons/react';
import { PAGES, type PageId, type Route } from '@/lib/router';
import { applyTheme, getPrefs, setTheme, subscribePrefs } from '@/lib/prefs';
import { useSyncExternalStore } from 'react';
import { useData } from '@/data/store';
import { relativeTime } from '@/lib/format';
import { Badge } from './ui';
import { CommandPalette } from './CommandPalette';

const NAV_ICONS: Record<PageId, ReactNode> = {
  overview: <House size={16} />,
  gratuits: <SquaresFour size={16} />,
  actus: <Newspaper size={16} />,
  alertes: <Bell size={16} />,
  comparateur: <ChartScatter size={16} />,
  generateur: <BracketsCurly size={16} />,
  astuces: <Lightbulb size={16} />,
  statut: <Heartbeat size={16} />,
};

function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--color-line)" strokeWidth="1.4" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="var(--color-line)" strokeWidth="1.4" />
        <path d="M12 12 L19 6" stroke="var(--color-ok)" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="12" r="1.8" fill="var(--color-ok)" />
      </svg>
      <span className="font-display text-[15px] font-semibold tracking-tight">
        AI Radar<span className="text-ok"> Hub</span>
      </span>
    </span>
  );
}

function SourceBadge() {
  const { status, mode, data, error } = useData();
  if (status === 'loading') return <Badge tone="muted">Chargement…</Badge>;
  if (status === 'error' || mode === 'offline') {
    return (
      <Badge tone="crit" dot title={error ?? 'Données indisponibles'}>
        Hors-ligne
      </Badge>
    );
  }
  const when = data?.meta.generated_at ? relativeTime(data.meta.generated_at) : '';
  if (mode === 'api') {
    return (
      <Badge tone="ok" dot title={`API live — snapshot ${when}`}>
        API live
      </Badge>
    );
  }
  return (
    <Badge tone="tech" dot title={`Snapshots ./data/*.json — ${when}`}>
      Snapshot vérifié
    </Badge>
  );
}

function ThemeToggle() {
  const prefs = useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
  return (
    <button
      type="button"
      className="btn btn-ghost px-2 py-1.5"
      aria-label={prefs.theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre'}
      title="Changer de thème (t)"
      onClick={() => setTheme(prefs.theme === 'dark' ? 'light' : 'dark')}
    >
      {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

function ShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const rows: Array<[string, string]> = [
    ['⌘K / Ctrl+K', 'Ouvrir la palette de commandes'],
    ['/', 'Rechercher (palette)'],
    ['j / k', 'Élément suivant / précédent'],
    ['m', 'Aller aux modèles gratuits'],
    ['f', 'Aller au fil d’actualités'],
    ['t', 'Basculer thème sombre / clair'],
    ['?', 'Afficher cette aide'],
    ['Échap', 'Fermer palette / panneau / aide'],
  ];
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Raccourcis clavier">
      <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card relative w-full max-w-md p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold">Raccourcis clavier</h2>
          <button type="button" className="btn btn-ghost px-2 py-1" onClick={onClose} aria-label="Fermer">
            <X size={14} />
          </button>
        </div>
        <dl className="mt-4 space-y-2">
          {rows.map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between gap-4 text-[12.5px]">
              <dt>
                <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px]">{key}</kbd>
              </dt>
              <dd className="text-right text-muted">{desc}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function Shell({
  route,
  navigate,
  children,
}: {
  route: Route;
  navigate: (page: PageId) => void;
  children: ReactNode;
}) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const cursorRef = useRef(-1);
  const { data } = useData();

  useEffect(() => {
    applyTheme(getPrefs().theme);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [route.page]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setHelpOpen(false);
        setMobileOpen(false);
      } else if (e.key === 't') {
        setTheme(getPrefs().theme === 'dark' ? 'light' : 'dark');
      } else if (e.key === 'm') {
        navigate('gratuits');
      } else if (e.key === 'f') {
        navigate('actus');
      } else if (e.key === 'j' || e.key === 'k') {
        if (paletteOpen || helpOpen) return;
        const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-kbd-item]'));
        if (nodes.length === 0) return;
        e.preventDefault();
        cursorRef.current =
          e.key === 'j'
            ? (cursorRef.current + 1) % nodes.length
            : (cursorRef.current - 1 + nodes.length) % nodes.length;
        const node = nodes[cursorRef.current]!;
        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        nodes.forEach((n) => n.removeAttribute('data-kbd-active'));
        node.setAttribute('data-kbd-active', 'true');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, paletteOpen, helpOpen]);

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Navigation principale">
      {PAGES.map((p) => {
        const active = route.page === p.id;
        return (
          <a
            key={p.id}
            href={p.path}
            aria-current={active ? 'page' : undefined}
            className={`group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
              active ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-surface hover:text-fg'
            }`}
          >
            <span className={active ? 'text-ok' : 'text-muted group-hover:text-fg'}>{NAV_ICONS[p.id]}</span>
            <span className="flex-1 truncate">{p.label}</span>
            {active && <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />}
          </a>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-bg text-fg">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-surface/60 backdrop-blur-sm lg:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <a href="#/" className="rounded">
            <Logo />
          </a>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
          <p className="mono-label px-2 pb-2">Modules</p>
          {nav}
          <div className="mt-5 border-t border-line pt-4">
            <p className="mono-label px-2 pb-2">Données</p>
            <dl className="space-y-1.5 px-2 text-[11.5px] text-muted">
              <div className="flex justify-between">
                <dt>Modèles</dt>
                <dd className="tnum font-mono text-fg">{data?.meta.counts.models ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Providers</dt>
                <dd className="tnum font-mono text-fg">{data?.meta.counts.providers ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Actus</dt>
                <dd className="tnum font-mono text-fg">{data?.meta.counts.news ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Sources OK</dt>
                <dd className="tnum font-mono text-fg">
                  {data ? `${data.meta.ok_count}/${data.meta.source_count}` : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <div className="shrink-0 border-t border-line px-4 py-2.5">
          <p className="mono-label leading-none">0 € · sans carte</p>
          <p className="mt-1 flex items-center justify-between gap-2 text-[10.5px] leading-tight text-muted">
            <span className="truncate">Snapshot {data ? relativeTime(data.meta.generated_at) : '—'}</span>
            <span className="tnum shrink-0 whitespace-nowrap font-mono">Réf. {data?.meta.reference_date ?? '—'}</span>
          </p>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/55" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(280px,84vw)] flex-col border-r border-line bg-surface">
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Logo />
              <button type="button" className="btn btn-ghost px-2 py-1" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu">
                <X size={16} />
              </button>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto p-2.5">{nav}</div>
          </div>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/85 px-3 backdrop-blur-md md:px-6">
          <button
            type="button"
            className="btn btn-ghost px-2 py-1.5 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu"
          >
            <List size={18} />
          </button>
          <div className="min-w-0 flex-1 truncate text-[12.5px] text-muted">
            <span className="text-fg">{PAGES.find((p) => p.id === route.page)?.label}</span>
            <span className="mx-2 text-line">/</span>
            <span className="hidden sm:inline">{PAGES.find((p) => p.id === route.page)?.hint}</span>
          </div>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="btn hidden items-center gap-2 text-muted sm:inline-flex"
            aria-label="Ouvrir la palette de commandes"
          >
            <span className="text-[12px]">Rechercher…</span>
            <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
          </button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="btn btn-ghost px-2 py-1.5 sm:hidden"
            aria-label="Rechercher"
          >
            <span className="text-[12px]">⌘K</span>
          </button>
          <SourceBadge />
          <ThemeToggle />
          <button
            type="button"
            className="btn btn-ghost px-2 py-1.5"
            onClick={() => setHelpOpen(true)}
            aria-label="Aide sur les raccourcis clavier"
            title="Raccourcis clavier (?)"
          >
            <Question size={16} />
          </button>
        </header>
        <main className="mx-auto w-full max-w-[1440px] min-w-0 px-3 py-5 md:px-6 md:py-7">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} navigate={navigate} />
      <ShortcutsHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
