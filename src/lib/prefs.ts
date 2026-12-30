import { z } from 'zod';

export const PrefsSchema = z.object({
  version: z.literal(1),
  theme: z.enum(['dark', 'light']).default('dark'),
  favorites: z.array(z.string()).max(500).default([]),
  read: z.array(z.string()).max(1000).default([]),
  hidden: z.array(z.string()).max(1000).default([]),
  compare: z.array(z.string()).max(4).default([]),
  favoritesTips: z.array(z.string()).max(200).default([]),
  savedConfigs: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        models: z.array(z.string().min(1)).max(20),
        createdAt: z.string(),
      }),
    )
    .max(20)
    .default([]),
});

export type Prefs = z.infer<typeof PrefsSchema>;

const STORAGE_KEY = 'ai-radar-hub:prefs';

export function defaultPrefs(): Prefs {
  return PrefsSchema.parse({ version: 1 });
}

function readStorage(): Prefs {
  if (typeof localStorage === 'undefined') return defaultPrefs();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPrefs();
    const parsed = PrefsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    /* stockage indisponible ou corrompu : on repart des valeurs par défaut */
  }
  return defaultPrefs();
}

let state: Prefs = readStorage();
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of listeners) cb();
}

function persist(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota dépassé ou mode privé : l'état reste en mémoire */
  }
}

export function getPrefs(): Prefs {
  return state;
}

export function subscribePrefs(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setPrefs(patch: Partial<Prefs>): void {
  state = PrefsSchema.parse({ ...state, ...patch });
  persist();
  emit();
}

export function toggleInList(key: 'favorites' | 'read' | 'hidden' | 'favoritesTips', id: string): void {
  const list = state[key];
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  setPrefs({ [key]: next } as Partial<Prefs>);
}

export function toggleCompare(id: string): { ok: boolean; reason?: string } {
  const has = state.compare.includes(id);
  if (has) {
    setPrefs({ compare: state.compare.filter((x) => x !== id) });
    return { ok: true };
  }
  if (state.compare.length >= 4) return { ok: false, reason: 'Comparateur limité à 4 modèles' };
  setPrefs({ compare: [...state.compare, id] });
  return { ok: true };
}

export function setTheme(theme: 'dark' | 'light'): void {
  setPrefs({ theme });
  applyTheme(theme);
}

export function applyTheme(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('light', theme === 'light');
  document.documentElement.classList.toggle('dark', theme === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f6f4ee' : '#0e0f14');
}

/** Sérialise les préférences pour l'export JSON (téléchargement ou copie). */
export function exportPrefs(): string {
  return JSON.stringify({ ...state, exported_at: new Date().toISOString() }, null, 2);
}

export type ImportResult = { ok: true; prefs: Prefs } | { ok: false; error: string };

/** Valide strictement un JSON importé avec Zod avant de l'appliquer. */
export function parseImportedPrefs(raw: string): ImportResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON illisible' };
  }
  const candidate = typeof json === 'object' && json !== null ? { ...(json as Record<string, unknown>) } : json;
  if (typeof candidate === 'object' && candidate !== null) delete (candidate as Record<string, unknown>).exported_at;
  const parsed = PrefsSchema.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `Schéma invalide${first ? ` (${first.path.join('.')}: ${first.message})` : ''}` };
  }
  return { ok: true, prefs: parsed.data };
}

export function importPrefs(raw: string): ImportResult {
  const res = parseImportedPrefs(raw);
  if (res.ok) {
    state = res.prefs;
    persist();
    applyTheme(state.theme);
    emit();
  }
  return res;
}

export function resetPrefs(): void {
  state = defaultPrefs();
  persist();
  applyTheme(state.theme);
  emit();
}
