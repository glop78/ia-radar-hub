/** Utilitaires de formatage partagés (aucune dépendance externe). */

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(n);
}

export function formatContext(tokens: number | null | undefined): string {
  if (!tokens || tokens <= 0) return '—';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1).replace('.', ',')} M`;
  }
  if (tokens >= 1_000) return `${Math.round(tokens / 1000)} K`;
  return String(tokens);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} Mo`;
}

/** Temps relatif en français, sans dépendance (now injectable pour les tests). */
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const diff = Math.round((now - t) / 1000);
  const abs = Math.abs(diff);
  const future = diff < 0;
  const fmt = (value: number, unit: string) => {
    const label = `${formatNumber(value)} ${unit}${value > 1 ? 's' : ''}`;
    return future ? `dans ${label}` : `il y a ${label}`;
  };
  if (abs < 45) return future ? 'dans un instant' : "à l'instant";
  if (abs < 3600) return fmt(Math.round(abs / 60), 'min');
  if (abs < 86400) return fmt(Math.round(abs / 3600), 'h');
  if (abs < 86400 * 31) return fmt(Math.round(abs / 86400), 'jour');
  if (abs < 86400 * 365) return fmt(Math.round(abs / (86400 * 30.4)), 'mois');
  return fmt(Math.round(abs / (86400 * 365)), 'an');
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(t));
}

/** Estimation de temps de lecture (200 mots/min, plancher 1 min). */
export function readingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export interface ParsedLimits {
  rpm: string | null;
  rpd: string | null;
  tpm: string | null;
  tpd: string | null;
  reset: string | null;
  raw: string[];
}

/** Extrait les limites réelles d'une chaîne libre sans rien inventer. */
export function parseLimits(rateLimit?: string | null, dailyLimit?: string | null): ParsedLimits {
  const raw = [rateLimit, dailyLimit].filter((s): s is string => Boolean(s && s.trim()));
  const joined = raw.join(' · ');
  const pick = (re: RegExp): string | null => {
    const m = re.exec(joined);
    return m ? m[0].trim() : null;
  };
  return {
    rpm: pick(/\b\d[\d,.]*\s*RPM\b/i) ?? pick(/\b\d[\d,.]*\s*(?:req(?:uests)?|requêtes?)\s*(?:\/\s*min|par minute)\b/i),
    rpd: pick(/\b\d[\d,.]*\s*RPD\b/i) ?? pick(/\b\d[\d,.]*\s*(?:req(?:uests)?|requêtes?)\s*(?:\/\s*(?:day|jour)|par jour)\b/i),
    tpm: pick(/\b\d[\d,.]*\s*[KkMm]?\s*TPM\b/i),
    tpd: pick(/\b\d[\d,.]*\s*[KkMm]?\s*TPD\b/i),
    reset: pick(/(?:reset|réinitialis\w*|fenêtre)[^·;]{0,24}/i),
    raw,
  };
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Chevron / numéro de page borné. */
export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function scoreTone(score: number): 'ok' | 'warn' | 'crit' | 'muted' {
  if (score >= 65) return 'ok';
  if (score >= 40) return 'warn';
  if (score > 0) return 'crit';
  return 'muted';
}
