import { lazy, Suspense, useCallback } from 'react';
import { DataProvider } from '@/data/store';
import { ToastProvider } from '@/components/Toast';
import { Shell } from '@/components/Shell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Skeleton } from '@/components/ui';
import { useRoute, type PageId } from '@/lib/router';

// Découpage par module : le premier écran ne charge ni Recharts ni la table.
const Overview = lazy(() => import('@/pages/Overview').then((m) => ({ default: m.Overview })));
const FreeModels = lazy(() => import('@/pages/FreeModels').then((m) => ({ default: m.FreeModels })));
const News = lazy(() => import('@/pages/News').then((m) => ({ default: m.News })));
const Alerts = lazy(() => import('@/pages/Alerts').then((m) => ({ default: m.Alerts })));
const Compare = lazy(() => import('@/pages/Compare').then((m) => ({ default: m.Compare })));
const Generator = lazy(() => import('@/pages/Generator').then((m) => ({ default: m.Generator })));
const Tips = lazy(() => import('@/pages/Tips').then((m) => ({ default: m.Tips })));
const Status = lazy(() => import('@/pages/Status').then((m) => ({ default: m.Status })));

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-14 w-full" />
      <div className="grid gap-3 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </div>
    </div>
  );
}

function Router() {
  const { route, navigate } = useRoute();
  const go = useCallback((page: PageId, params?: Record<string, string | undefined>) => navigate(page, params), [navigate]);

  let page;
  switch (route.page) {
    case 'gratuits':
      page = <FreeModels route={route} navigate={go} />;
      break;
    case 'actus':
      page = <News route={route} navigate={go} />;
      break;
    case 'alertes':
      page = <Alerts />;
      break;
    case 'comparateur':
      page = <Compare route={route} navigate={go} />;
      break;
    case 'generateur':
      page = <Generator route={route} navigate={go} />;
      break;
    case 'astuces':
      page = <Tips route={route} navigate={go} />;
      break;
    case 'statut':
      page = <Status route={route} navigate={go} />;
      break;
    default:
      page = <Overview navigate={go} />;
  }

  return (
    <Shell route={route} navigate={navigate}>
      <ErrorBoundary resetKey={route.raw}>
        <Suspense fallback={<PageFallback />}>{page}</Suspense>
      </ErrorBoundary>
    </Shell>
  );
}

export function App() {
  return (
    <DataProvider>
      <ToastProvider>
        <Router />
      </ToastProvider>
    </DataProvider>
  );
}
