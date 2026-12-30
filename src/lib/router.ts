import { useCallback, useEffect, useMemo, useState } from 'react';

export type PageId =
  | 'overview'
  | 'gratuits'
  | 'actus'
  | 'alertes'
  | 'comparateur'
  | 'generateur'
  | 'astuces'
  | 'statut';

export const PAGES: Array<{ id: PageId; path: string; label: string; hint: string }> = [
  { id: 'overview', path: '#/', label: "Vue d'ensemble", hint: 'Briefing, KPI, top choix' },
  { id: 'gratuits', path: '#/gratuits', label: 'Gratuits & quotas', hint: 'Explorateur de modèles' },
  { id: 'actus', path: '#/actus', label: 'Actualités', hint: 'Fil dédupliqué FR/EN' },
  { id: 'alertes', path: '#/alertes', label: 'Alertes & promos', hint: 'Timeline et diff' },
  { id: 'comparateur', path: '#/comparateur', label: 'Comparateur', hint: 'Graphiques et harnais' },
  { id: 'generateur', path: '#/generateur', label: 'Générateur', hint: 'Configs 1-clic' },
  { id: 'astuces', path: '#/astuces', label: 'Astuces', hint: '14 fiches pratiques' },
  { id: 'statut', path: '#/statut', label: 'Statut & sources', hint: 'Santé, budget, admin' },
];

const PATH_TO_PAGE: Record<string, PageId> = {
  '': 'overview',
  '/': 'overview',
  '/gratuits': 'gratuits',
  '/actus': 'actus',
  '/alertes': 'alertes',
  '/comparateur': 'comparateur',
  '/generateur': 'generateur',
  '/astuces': 'astuces',
  '/statut': 'statut',
};

export interface Route {
  page: PageId;
  params: URLSearchParams;
  raw: string;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = (pathPart || '/').replace(/\/+$/, '') || '/';
  const page = PATH_TO_PAGE[path] ?? PATH_TO_PAGE[`/${path.replace(/^\//, '')}`] ?? 'overview';
  return { page, params: new URLSearchParams(queryPart), raw };
}

export function buildHash(page: PageId, params?: URLSearchParams | Record<string, string | undefined>): string {
  const base = PAGES.find((p) => p.id === page)?.path ?? '#/';
  const sp = params instanceof URLSearchParams ? params : new URLSearchParams();
  if (!(params instanceof URLSearchParams) && params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, v);
    }
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function useRoute(): { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void } {
  const [hash, setHash] = useState(() => (typeof window === 'undefined' ? '#/' : window.location.hash || '#/'));

  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const route = useMemo(() => parseHash(hash), [hash]);

  const navigate = useCallback((page: PageId, params?: Record<string, string | undefined>) => {
    const next = buildHash(page, params);
    if (window.location.hash !== next) window.location.hash = next;
  }, []);

  return { route, navigate };
}

/**
 * État synchronisé avec l'URL (filtres partageables).
 * `setParams` fusionne les clés : une valeur vide ou undefined supprime la clé.
 */
export function useQueryState(
  route: Route,
  navigate: (page: PageId, params?: Record<string, string | undefined>) => void,
): {
  get: (key: string, fallback?: string) => string;
  set: (patch: Record<string, string | undefined>) => void;
  reset: () => void;
} {
  const get = useCallback((key: string, fallback = '') => route.params.get(key) ?? fallback, [route.params]);

  const set = useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(route.params);
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === '') next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      const base = PAGES.find((p) => p.id === route.page)?.path ?? '#/';
      window.location.hash = qs ? `${base}?${qs}` : base;
      // Si la page courante est déjà à cette valeur, forcer la mise à jour.
      if (window.location.hash === (qs ? `${base}?${qs}` : base)) {
        navigate(route.page, Object.fromEntries(next.entries()));
      }
    },
    [route, navigate],
  );

  const reset = useCallback(() => {
    navigate(route.page, {});
  }, [route.page, navigate]);

  return { get, set, reset };
}
