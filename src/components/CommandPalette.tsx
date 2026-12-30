import { useEffect, useMemo, useRef, useState } from 'react';
import { Command } from 'cmdk';
import { ArrowRight, BracketsCurly, Lightbulb, Moon, Newspaper, SquaresFour, Sun } from '@phosphor-icons/react';
import { PAGES, type PageId } from '@/lib/router';
import { useData } from '@/data/store';
import { buildSearchDocs, buildSearchIndex, runSearch } from '@/lib/search';
import { getPrefs, setTheme } from '@/lib/prefs';
import { useToast } from './Toast';

export function CommandPalette({
  open,
  onClose,
  navigate,
}: {
  open: boolean;
  onClose: () => void;
  navigate: (page: PageId) => void;
}) {
  const { data } = useData();
  const [query, setQuery] = useState('');
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const index = useMemo(() => {
    if (!data) return null;
    return buildSearchIndex(buildSearchDocs(data.models, data.news, data.tips));
  }, [data]);

  const hits = useMemo(() => {
    if (!index) return [];
    return runSearch(index, query, 5);
  }, [index, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const go = (fn: () => void) => {
    fn();
    onClose();
  };

  const closeAndHash = (hash: string) => go(() => { window.location.hash = hash; });

  const modelHits = hits.filter((h) => h.type === 'model');
  const newsHits = hits.filter((h) => h.type === 'news');
  const tipHits = hits.filter((h) => h.type === 'tip');
  const q = query.trim();

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center p-3 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Palette de commandes">
      <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card relative w-full max-w-xl overflow-hidden bg-bg shadow-2xl">
        <Command shouldFilter={false} label="Palette de commandes" className="flex flex-col">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <span className="mono-label">/</span>
            <Command.Input
              ref={inputRef}
              value={query}
              onValueChange={setQuery}
              placeholder="Rechercher un modèle, une actu, une astuce…"
              className="w-full bg-transparent py-3 text-[13px] text-fg outline-none placeholder:text-muted"
              onKeyDown={(e) => {
                if (e.key === 'Escape') onClose();
              }}
            />
            <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">Échap</kbd>
          </div>
          <Command.List className="scroll-thin max-h-[min(60vh,460px)] overflow-y-auto p-2">
            <Command.Empty className="px-3 py-6 text-center text-[12.5px] text-muted">
              {q.length < 2 ? 'Tapez au moins 2 caractères pour rechercher.' : 'Aucun résultat dans le snapshot.'}
            </Command.Empty>

            {!q && (
              <Command.Group heading="Navigation" className="[&_[cmdk-group-heading]]:mono-label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {PAGES.map((p) => (
                  <Command.Item
                    key={p.id}
                    value={`page-${p.id}`}
                    onSelect={() => closeAndHash(p.path)}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
                  >
                    <ArrowRight size={13} className="text-muted" />
                    <span className="flex-1">{p.label}</span>
                    <span className="text-[11px] text-muted">{p.hint}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {q.length >= 2 && modelHits.length > 0 && (
              <Command.Group heading="Modèles" className="[&_[cmdk-group-heading]]:mono-label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {modelHits.map((h) => (
                  <Command.Item
                    key={h.refId}
                    value={`model-${h.refId}`}
                    onSelect={() => closeAndHash(`#/gratuits?open=${encodeURIComponent(h.refId)}`)}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
                  >
                    <SquaresFour size={14} className="mt-0.5 shrink-0 text-ok" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{h.title}</span>
                      <span className="block truncate font-mono text-[10.5px] text-muted">{h.subtitle}</span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {q.length >= 2 && newsHits.length > 0 && (
              <Command.Group heading="Actualités" className="[&_[cmdk-group-heading]]:mono-label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {newsHits.map((h) => (
                  <Command.Item
                    key={h.refId}
                    value={`news-${h.refId}`}
                    onSelect={() => closeAndHash(`#/actus?open=${encodeURIComponent(h.refId)}`)}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
                  >
                    <Newspaper size={14} className="mt-0.5 shrink-0 text-tech" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{h.title}</span>
                      <span className="block truncate text-[10.5px] text-muted">{h.subtitle}</span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {q.length >= 2 && tipHits.length > 0 && (
              <Command.Group heading="Astuces" className="[&_[cmdk-group-heading]]:mono-label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {tipHits.map((h) => (
                  <Command.Item
                    key={h.refId}
                    value={`tip-${h.refId}`}
                    onSelect={() => closeAndHash(`#/astuces?open=${encodeURIComponent(h.refId)}`)}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
                  >
                    <Lightbulb size={14} className="mt-0.5 shrink-0 text-warn" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{h.title}</span>
                      <span className="block truncate text-[10.5px] text-muted">{h.subtitle}</span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            <Command.Group heading="Actions" className="[&_[cmdk-group-heading]]:mono-label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
              <Command.Item
                value="action-theme"
                onSelect={() =>
                  go(() => {
                    setTheme(getPrefs().theme === 'dark' ? 'light' : 'dark');
                    toast.push('Thème basculé', 'info');
                  })
                }
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
              >
                {getPrefs().theme === 'dark' ? <Sun size={14} className="text-muted" /> : <Moon size={14} className="text-muted" />}
                Basculer le thème clair / sombre
              </Command.Item>
              <Command.Item
                value="action-generator"
                onSelect={() => closeAndHash('#/generateur')}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
              >
                <BracketsCurly size={14} className="text-muted" />
                Générer une config LiteLLM / AGENTS.md
              </Command.Item>
              {data && data.models[0] && (
                <Command.Item
                  value="action-copy-top-model"
                  onSelect={() =>
                    go(() => {
                      const top = [...data.models].sort((a, b) => b.quality_score - a.quality_score)[0];
                      if (top) {
                        void navigator.clipboard?.writeText(top.id).then(
                          () => toast.push(`ID copié : ${top.id}`, 'ok'),
                          () => toast.push('Copie impossible', 'warn'),
                        );
                      }
                    })
                  }
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[12.5px] text-fg data-[selected=true]:bg-surface-2"
                >
                  <ArrowRight size={14} className="text-muted" />
                  Copier l’ID du modèle le mieux noté
                </Command.Item>
              )}
            </Command.Group>
          </Command.List>
          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[10.5px] text-muted">
            <span>↑↓ naviguer · Entrée ouvrir</span>
            <button type="button" className="hover:text-fg" onClick={() => navigate('statut')}>
              État des sources
            </button>
          </div>
        </Command>
      </div>
    </div>
  );
}
