import type { NewsItem, TranslationsCache } from '../../packages/core/src/schema';
import { hashString } from '../../packages/core/src/decode';
import { safeFetch } from '../../packages/core/src/security';

export interface TranslateEnv {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_TRANSLATE_MODEL?: string;
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  MYMEMORY_EMAIL?: string;
}

export interface TranslateStats {
  translated: number;
  untranslated: number;
  cacheSize: number;
  providers: Record<string, number>;
}

export interface TranslateResult {
  items: NewsItem[];
  cache: TranslationsCache;
  stats: TranslateStats;
}

const MYMEMORY_MAX_BYTES = 450;
const MYMEMORY_MAX_REQUESTS = 40;
const CF_MAX_TEXTS = 30;

const enc = new TextEncoder();

/** Normalise les espaces insécables et la ponctuation produits par les traducteurs. */
export function normalizeFr(input: string): string {
  return input
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
export function byteLength(s: string): number {
  return enc.encode(s).byteLength;
}

/** Clé de cache stable : hash(url + titre [+ suffixe]). */
export function cacheKey(url: string, title: string): string {
  return `t_${hashString(`${url}||${title}`)}`;
}

/**
 * Découpe un texte en morceaux <= maxBytes octets UTF-8 (contrainte MyMemory),
 * en respectant les phrases puis les mots, sans jamais couper un caractère multioctet.
 */
export function chunkByBytes(text: string, maxBytes: number = MYMEMORY_MAX_BYTES): string[] {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (byteLength(clean) <= maxBytes) return [clean];

  const sentences = clean.match(/[^.!?;:\n]+[.!?;:\n]*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;
    if (byteLength(piece) > maxBytes) {
      flush();
      // Découpe par mots, puis en dernier recours caractère par caractère.
      let buf = '';
      for (const word of piece.split(' ')) {
        const candidate = buf ? `${buf} ${word}` : word;
        if (byteLength(candidate) > maxBytes) {
          if (buf) chunks.push(buf);
          buf = '';
          if (byteLength(word) > maxBytes) {
            let acc = '';
            for (const ch of word) {
              if (byteLength(acc + ch) > maxBytes) {
                chunks.push(acc);
                acc = ch;
              } else {
                acc += ch;
              }
            }
            if (acc) buf = acc;
          } else {
            buf = word;
          }
        } else {
          buf = candidate;
        }
      }
      if (buf) chunks.push(buf);
      continue;
    }
    const candidate = current ? `${current} ${piece}` : piece;
    if (byteLength(candidate) > maxBytes) {
      flush();
      current = piece;
    } else {
      current = candidate;
    }
  }
  flush();
  return chunks;
}

/* ------------------------------------------------------------------ */
/* Fournisseurs de traduction                                          */
/* ------------------------------------------------------------------ */

const SYSTEM_PROMPT =
  'You are a translation engine. Translate each English string into natural, neutral French. ' +
  'Keep product names, model names and URLs unchanged. Return ONLY a JSON array of strings, ' +
  'same length and same order as the input array. No commentary, no markdown fences.';

async function openRouterModel(apiKey: string, preferred?: string): Promise<string | null> {
  if (preferred) return preferred;
  const res = await safeFetch('https://openrouter.ai/api/v1/models', { maxBytes: 3_000_000, timeoutMs: 15_000 });
  if (!res.ok) return null;
  try {
    const doc = JSON.parse(res.body) as { data?: Array<{ id: string }> };
    const free = (doc.data ?? []).filter((m) => typeof m.id === 'string' && m.id.endsWith(':free'));
    const good = free.find((m) => !/reasoning|thinking|-r1|thinking/i.test(m.id));
    return (good ?? free[0])?.id ?? null;
  } catch {
    return null;
  }
}

async function translateWithOpenRouter(texts: string[], env: TranslateEnv): Promise<Array<string | null>> {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return texts.map(() => null);
  const model = await openRouterModel(apiKey, env.OPENROUTER_TRANSLATE_MODEL?.trim());
  if (!model) return texts.map(() => null);

  const res = await safeFetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    timeoutMs: 45_000,
    maxBytes: 2_000_000,
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      'x-title': 'AI Radar Hub',
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(texts) },
      ],
    }),
  });
  if (!res.ok) return texts.map(() => null);

  try {
    const doc = JSON.parse(res.body) as { choices?: Array<{ message?: { content?: string } }> };
    const content = doc.choices?.[0]?.message?.content ?? '';
    const start = content.indexOf('[');
    const end = content.lastIndexOf(']');
    if (start === -1 || end <= start) return texts.map(() => null);
    const parsed = JSON.parse(content.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed)) return texts.map(() => null);
    return texts.map((_, i) => (typeof parsed[i] === 'string' && (parsed[i] as string).trim() ? (parsed[i] as string).trim() : null));
  } catch {
    return texts.map(() => null);
  }
}

async function translateWithWorkersAi(text: string, env: TranslateEnv): Promise<string | null> {
  const account = env.CF_ACCOUNT_ID?.trim();
  const token = env.CF_API_TOKEN?.trim();
  if (!account || !token) return null;
  const res = await safeFetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/@cf/meta/m2m100-1.2b`,
    {
      method: 'POST',
      timeoutMs: 20_000,
      maxBytes: 500_000,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text, source_lang: 'en', target_lang: 'fr' }),
    },
  );
  if (!res.ok) return null;
  try {
    const doc = JSON.parse(res.body) as { result?: { translated_text?: string; translations?: Array<{ translated_text?: string }> } };
    const out = doc.result?.translated_text ?? doc.result?.translations?.[0]?.translated_text ?? null;
    return typeof out === 'string' && out.trim() ? out.trim() : null;
  } catch {
    return null;
  }
}

let myMemoryRequests = 0;

/** MyMemory : quota gratuit, découpage < 450 octets, cap strict de requêtes par run. */
export async function translateWithMyMemory(text: string, email?: string): Promise<string | null> {
  if (myMemoryRequests >= MYMEMORY_MAX_REQUESTS) return null;
  const chunks = chunkByBytes(text, MYMEMORY_MAX_BYTES);
  if (chunks.length === 0) return null;
  const parts: string[] = [];
  for (const chunk of chunks) {
    if (myMemoryRequests >= MYMEMORY_MAX_REQUESTS) return null;
    myMemoryRequests += 1;
    const qs = new URLSearchParams({ q: chunk, langpair: 'en|fr' });
    if (email && email.trim()) qs.set('de', email.trim());
    const res = await safeFetch(`https://api.mymemory.translated.net/get?${qs.toString()}`, {
      timeoutMs: 12_000,
      maxBytes: 300_000,
    });
    if (!res.ok) return null; // 403 cloud toléré -> fallback propre
    try {
      const doc = JSON.parse(res.body) as { responseStatus?: number; responseData?: { translatedText?: string } };
      if (doc.responseStatus !== 200) return null;
      const out = doc.responseData?.translatedText;
      if (typeof out !== 'string' || !out.trim() || /MYMEMORY WARNING/i.test(out)) return null;
      parts.push(out.trim());
    } catch {
      return null;
    }
  }
  return parts.join(' ');
}

export function resetMyMemoryCounter(): void {
  myMemoryRequests = 0;
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

/**
 * Traduit en FR uniquement les actualités anglaises nouvelles (absentes du cache).
 * Ordre : OpenRouter :free (lot JSON) -> Workers AI m2m100 -> MyMemory -> non traduit.
 */
export async function translateNews(
  items: NewsItem[],
  cache: TranslationsCache,
  env: TranslateEnv,
  now: string,
  opts: { offline?: boolean } = {},
): Promise<TranslateResult> {
  const entries = { ...cache.entries };
  const providers: Record<string, number> = {};
  let translated = 0;
  let untranslated = 0;

  interface Pending {
    key: string;
    text: string;
    kind: 'title' | 'summary';
    itemIndex: number;
  }

  const pending: Pending[] = [];
  const pendingKeys = new Set<string>();

  items.forEach((item, index) => {
    if (item.lang !== 'en') return;
    const titleKey = cacheKey(item.url, item.titleOriginal);
    const summaryKey = cacheKey(item.url, `${item.titleOriginal}|summary`);
    const push = (key: string, text: string, kind: 'title' | 'summary') => {
      const clean = text.trim();
      if (!clean || pendingKeys.has(key)) return;
      if (entries[key]) return;
      pendingKeys.add(key);
      pending.push({ key, text: clean, kind, itemIndex: index });
    };
    push(titleKey, item.titleOriginal, 'title');
    if (item.summaryOriginal) push(summaryKey, item.summaryOriginal.slice(0, 400), 'summary');
  });

  // 1) OpenRouter en lot unique
  if (pending.length > 0 && !opts.offline && env.OPENROUTER_API_KEY) {
    const texts = pending.map((p) => p.text);
    const outs = await translateWithOpenRouter(texts, env);
    outs.forEach((fr, i) => {
      const p = pending[i]!;
      if (fr) {
        entries[p.key] = { fr: normalizeFr(fr), provider: 'openrouter', at: now };
        providers.openrouter = (providers.openrouter ?? 0) + 1;
      }
    });
  }

  // 2) Workers AI m2m100 pour les restants
  if (!opts.offline && env.CF_ACCOUNT_ID && env.CF_API_TOKEN) {
    let count = 0;
    for (const p of pending) {
      if (entries[p.key] || count >= CF_MAX_TEXTS) continue;
      const fr = await translateWithWorkersAi(p.text, env);
      if (fr) {
        entries[p.key] = { fr: normalizeFr(fr), provider: 'workers_ai', at: now };
        providers.workers_ai = (providers.workers_ai ?? 0) + 1;
        count += 1;
      }
    }
  }

  // 3) MyMemory pour les restants (cap global 40 requêtes/run)
  for (const p of opts.offline ? [] : pending) {
    if (entries[p.key]) continue;
    const fr = await translateWithMyMemory(p.text, env.MYMEMORY_EMAIL);
    if (fr) {
      entries[p.key] = { fr: normalizeFr(fr), provider: 'mymemory', at: now };
      providers.mymemory = (providers.mymemory ?? 0) + 1;
    }
  }

  // Application aux actualités
  const result: NewsItem[] = items.map((item) => {
    if (item.lang !== 'en') return item;
    const titleKey = cacheKey(item.url, item.titleOriginal);
    const summaryKey = cacheKey(item.url, `${item.titleOriginal}|summary`);
    const titleFr = entries[titleKey]?.fr ? normalizeFr(entries[titleKey]!.fr) : undefined;
    const summaryFr = entries[summaryKey]?.fr ? normalizeFr(entries[summaryKey]!.fr) : undefined;
    if (titleFr) {
      translated += 1;
      return {
        ...item,
        title: titleFr,
        summary_fr: summaryFr ?? item.summary_fr,
        translationStatus: 'auto_fr' as const,
      };
    }
    untranslated += 1;
    return { ...item, translationStatus: 'untranslated' as const };
  });

  const nextCache: TranslationsCache = {
    version: 1,
    updated_at: now,
    entries,
  };

  return {
    items: result,
    cache: nextCache,
    stats: {
      translated,
      untranslated,
      cacheSize: Object.keys(entries).length,
      providers,
    },
  };
}
