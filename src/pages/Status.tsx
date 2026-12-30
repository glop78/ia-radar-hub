import { useMemo, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  Download,
  Heartbeat,
  LockKey,
  ShieldCheck,
  Upload,
  Warning,
} from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { useQueryState, type PageId, type Route } from '@/lib/router';
import { formatNumber, relativeTime } from '@/lib/format';
import { datedFilename, downloadText } from '@/lib/opml';
import { exportPrefs, importPrefs, resetPrefs } from '@/lib/prefs';
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { BudgetTable, ExcludedSourcesTable } from '@/components/StatusReference';

export function Status({ route, navigate }: { route: Route; navigate: (page: PageId, params?: Record<string, string | undefined>) => void }) {
  const { data, status, error, reload, mode, warnings } = useData();
  const qs = useQueryState(route, navigate);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [healthFilter, setHealthFilter] = useState('all');
  const [healthQuery, setHealthQuery] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [admin, setAdmin] = useState<{ state: 'idle' | 'loading' | 'locked' | 'ok' | 'error'; message: string }>({
    state: 'idle',
    message: '',
  });

  const runs = useMemo(() => {
    const q = healthQuery.trim().toLowerCase();
    return [...(data?.health.runs ?? [])]
      .filter((r) => {
        if (healthFilter === 'ok' && !r.ok) return false;
        if (healthFilter === 'failed' && r.ok) return false;
        if (q && !`${r.source} ${r.error ?? ''} ${r.id}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(a.ok) - Number(b.ok) || b.ms - a.ms);
  }, [data?.health.runs, healthFilter, healthQuery]);

  async function checkAdmin() {
    setAdmin({ state: 'loading', message: '' });
    try {
      const res = await fetch('./api/admin/status', { headers: { Accept: 'application/json' } });
      if (res.status === 401 || res.status === 403) {
        setAdmin({ state: 'locked', message: 'Accès refusé (401/403) : un JWT Cloudflare Access valide est requis. Le panneau reste verrouillé (fail-closed).' });
        return;
      }
      if (res.status === 404 || res.status === 503) {
        setAdmin({ state: 'error', message: `Panneau admin indisponible (HTTP ${res.status}) : Worker non déployé ou Access non configuré.` });
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, unknown>;
      setAdmin({ state: 'ok', message: JSON.stringify(json, null, 2) });
    } catch (e) {
      setAdmin({ state: 'error', message: `Vérification impossible : ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  async function onImportFile(file: File) {
    setImportError(null);
    try {
      const text = await file.text();
      const res = importPrefs(text);
      if (!res.ok) {
        setImportError(res.error);
        toast.push(`Import refusé : ${res.error}`, 'crit');
      } else {
        toast.push('Préférences importées et validées (Zod)', 'ok');
      }
    } catch {
      setImportError('Lecture du fichier impossible');
    }
  }

  if (status === 'error' && !data) {
    return <EmptyState title="Statut indisponible" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />;
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="M7 · Transparence & exploitation"
        title="Statut, sources & budget"
        description={
          <>
            Santé réelle des {data.health.summary.total} sources collectées, liste des sources exclues fin 2026, plafonds
            gratuits utilisés et gestion des préférences locales. Aucune métrique n’est inventée.
          </>
        }
        actions={
          <Badge tone={mode === 'api' ? 'ok' : 'tech'} dot>
            {mode === 'api' ? 'API live' : 'Snapshot statique'}
          </Badge>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Sources totales', data.health.summary.total, 'muted'],
          ['Sources OK', data.health.summary.ok, 'ok'],
          ['Sources en échec', data.health.summary.failed, 'warn'],
          ['Snapshot', relativeTime(data.meta.generated_at), 'tech'],
        ].map(([label, value, tone]) => (
          <div key={String(label)} className="card px-4 py-3">
            <p className="mono-label">{label}</p>
            <p className={`tnum font-display mt-1.5 text-xl font-semibold ${tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'tech' ? 'text-tech' : 'text-fg'}`}>
              {typeof value === 'number' ? formatNumber(value) : value}
            </p>
          </div>
        ))}
      </section>

      {warnings.length > 0 && (
        <div className="card border-warn/40 p-3 text-[12px] text-warn">
          <p className="flex items-center gap-1.5 font-medium"><Warning size={14} /> Avertissements de validation</p>
          <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-[11.5px] text-muted">
            {warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </div>
      )}

      <section aria-label="Santé des sources">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="mono-label flex items-center gap-1.5">
            <Heartbeat size={13} /> Santé des {data.health.runs.length} sources
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              className="input w-auto max-w-[180px] py-1 text-[12px]"
              type="search"
              placeholder="Filtrer une source…"
              value={healthQuery}
              onChange={(e) => setHealthQuery(e.target.value)}
              aria-label="Filtrer les sources"
            />
            {[['all', 'Toutes'], ['ok', 'OK'], ['failed', 'En échec']].map(([v, label]) => (
              <button key={v} type="button" className={`chip ${healthFilter === v ? 'chip-active' : ''}`} onClick={() => setHealthFilter(v!)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="card overflow-hidden">
          <div className="scroll-thin max-h-[420px] overflow-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-surface-2">
                <tr className="border-b border-line">
                  {['Source', 'Tier', 'Statut', 'HTTP', 'Latence', 'Éléments', 'Erreur / note'].map((h) => (
                    <th key={h} className="mono-label px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 hover:bg-surface-2/50">
                    <td className="px-3 py-2 text-[12px] font-medium text-fg">{r.source}</td>
                    <td className="tnum px-3 py-2 font-mono text-[11px] text-muted">T{r.tier}</td>
                    <td className="px-3 py-2">
                      <Badge tone={r.ok ? 'ok' : 'crit'}>{r.ok ? 'OK' : 'Échec'}</Badge>
                    </td>
                    <td className="tnum px-3 py-2 font-mono text-[11px]">{r.http_status ?? '—'}</td>
                    <td className="tnum px-3 py-2 font-mono text-[11px]">{formatNumber(r.ms)} ms</td>
                    <td className="tnum px-3 py-2 font-mono text-[11px]">{r.items}</td>
                    <td className="max-w-[340px] px-3 py-2 text-[11px] leading-snug text-muted">{r.error ?? '—'}</td>
                  </tr>
                ))}
                {runs.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[12px] text-muted">Aucune source ne correspond au filtre.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-label="Sources exclues">
          <h2 className="mono-label mb-3 flex items-center gap-1.5">
            <Warning size={13} /> Sources exclues ou bloquées — fin 2026
          </h2>
          <ExcludedSourcesTable />
        </section>

        <section aria-label="Budget gratuit Cloudflare">
          <h2 className="mono-label mb-3 flex items-center gap-1.5">
            <ShieldCheck size={13} /> Budget 0 € — plafonds Cloudflare Free & CI
          </h2>
          <BudgetTable />
          <p className="mt-2 text-[11px] leading-snug text-muted">
            Plafonds publics vérifiés le 30 déc. 2026 ; à revérifier avant montée en charge :{' '}
            <a className="text-tech hover:underline" href="https://developers.cloudflare.com/workers/platform/limits/" target="_blank" rel="noopener noreferrer">Workers</a>{' · '}
            <a className="text-tech hover:underline" href="https://developers.cloudflare.com/d1/platform/limits/" target="_blank" rel="noopener noreferrer">D1</a>{' · '}
            <a className="text-tech hover:underline" href="https://developers.cloudflare.com/workers-ai/platform/pricing/" target="_blank" rel="noopener noreferrer">Workers AI</a>.
          </p>
        </section>
      </div>

      <section className="card p-4" aria-label="Règle EEE Gemini gratuit">
        <h2 className="mono-label mb-2">Rappel CGU — offres gratuites Gemini / AI Studio et EEE</h2>
        <p className="text-[12.5px] leading-relaxed text-muted">
          Règle d’annotation : seuls les statuts documentés par l’éditeur sont renseignés. Google AI Studio est classé{' '}
          <code className="font-mono text-fg">personal_only_no_end_users</code> (palier gratuit réservé aux prototypes et à
          l’usage personnel, hors mise à disposition d’utilisateurs finaux), OVHcloud AI Endpoints est{' '}
          <code className="font-mono text-fg">ok</code> (UE), et les 3 modèles Cloudflare Workers AI les mieux scorés du
          snapshot sont <code className="font-mono text-fg">ok</code> + <code className="font-mono text-fg">zdr</code>.
          Toutes les autres offres restent <code className="font-mono text-fg">unknown</code> : aucune conformité n’est
          déduite. Le filtre EEE-RGPD n’affiche que les statuts <code className="font-mono text-fg">ok</code> ; avant tout
          usage professionnel, contrôlez les CGU en vigueur et privilégiez une politique de données documentée{' '}
          <code className="font-mono text-fg">zdr</code> ou <code className="font-mono text-fg">no_training</code>.
        </p>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-label="Préférences">
          <h2 className="mono-label mb-3">Préférences locales (export / import)</h2>
          <div className="card space-y-3 p-4">
            <p className="text-[12px] leading-relaxed text-muted">
              Favoris, actus lues/masquées, comparateur et thème sont stockés uniquement dans votre navigateur
              (localStorage). L’import est validé par Zod avant application.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  downloadText(datedFilename('ai-radar-prefs', 'json'), exportPrefs(), 'application/json;charset=utf-8');
                  toast.push('Préférences exportées', 'ok');
                }}
              >
                <Download size={13} /> Exporter en JSON
              </button>
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                <Upload size={13} /> Importer un JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onImportFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  resetPrefs();
                  setImportError(null);
                  toast.push('Préférences réinitialisées', 'info');
                }}
              >
                Réinitialiser
              </button>
            </div>
            {importError && <p className="text-[11.5px] text-crit">Import refusé : {importError}</p>}
          </div>
        </section>

        <section aria-label="Panneau admin">
          <h2 className="mono-label mb-3 flex items-center gap-1.5">
            <LockKey size={13} /> Panneau admin (Cloudflare Access)
          </h2>
          <div className="card space-y-3 p-4">
            <p className="text-[12px] leading-relaxed text-muted">
              Les routes <code className="font-mono text-fg">/api/admin/*</code> vérifient cryptographiquement un JWT
              Cloudflare Access (RS256 via JWKS, fail-closed). Sans jeton valide, le panneau reste verrouillé.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => void checkAdmin()}
              disabled={admin.state === 'loading' || mode !== 'api'}
              title={mode === 'api' ? 'Vérifier le JWT Cloudflare Access' : 'Disponible uniquement avec le Worker Cloudflare'}
            >
              {admin.state === 'loading' ? 'Vérification…' : 'Tester l’accès admin'}
            </button>
            {admin.state !== 'idle' && admin.state !== 'loading' && (
              <div className={`rounded-[var(--radius-card)] border px-3 py-2 text-[11.5px] leading-relaxed ${admin.state === 'ok' ? 'border-line bg-surface' : 'border-line text-muted'}`}>
                {admin.state === 'ok' ? (
                  <pre className="code-wrap max-h-[200px] overflow-auto">{admin.message}</pre>
                ) : (
                  admin.message
                )}
              </div>
            )}
            {mode !== 'api' && (
              <p className="text-[11px] text-muted">Mode statique : le panneau admin n’est disponible qu’avec le Worker Cloudflare déployé.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
