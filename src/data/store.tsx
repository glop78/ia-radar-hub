import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadDataset } from './client';
import type { DataState, Dataset } from './types';

interface DataContextValue extends DataState {
  reload: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DataState>({
    status: 'loading',
    mode: 'static',
    data: null,
    error: null,
    loadedAt: null,
    warnings: [],
  });

  const run = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading', error: null }));
    try {
      const { mode, dataset, warnings } = await loadDataset();
      setState({
        status: 'ready',
        mode,
        data: dataset,
        error: null,
        loadedAt: new Date().toISOString(),
        warnings,
      });
    } catch (error) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setState({
        status: 'error',
        mode: offline ? 'offline' : 'static',
        data: null,
        error: error instanceof Error ? error.message : String(error),
        loadedAt: null,
        warnings: [],
      });
    }
  }, []);

  useEffect(() => {
    void run();
    const onOnline = () => {
      if (state.status === 'error') void run();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const value = useMemo<DataContextValue>(() => ({ ...state, reload: () => void run() }), [state, run]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData doit être utilisé dans <DataProvider>');
  return ctx;
}

/** Accès direct aux données quand elles sont garanties chargées. */
export function useDataset(): Dataset {
  const { data } = useData();
  if (!data) throw new Error('Données non chargées');
  return data;
}
