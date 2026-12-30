import type { CardRequirement, DataPolicy, EeaStatus, Provider } from '../../../packages/core/src/schema';

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const PROVIDER_LABELS: Record<string, string> = {
  google: 'Google',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  meta: 'Meta',
  'meta-llama': 'Meta',
  deepseek: 'DeepSeek',
  mistralai: 'Mistral AI',
  mistral: 'Mistral AI',
  qwen: 'Qwen',
  'x-ai': 'xAI',
  nvidia: 'NVIDIA',
  moonshotai: 'Moonshot AI',
  microsoft: 'Microsoft',
  'amazon': 'Amazon',
  cohere: 'Cohere',
  'z-ai': 'Z.ai',
  'zhipu': 'Zhipu AI',
  minimax: 'MiniMax',
  baidu: 'Baidu',
  bytedance: 'ByteDance',
  'bytedance-seed': 'ByteDance',
  'prime-intellect': 'Prime Intellect',
  'arcee-ai': 'Arcee AI',
  'allenai': 'Ai2',
  inflection: 'Inflection',
  nousresearch: 'Nous Research',
  tencent: 'Tencent',
  'ibm-granite': 'IBM',
  ibm: 'IBM',
  liquid: 'Liquid AI',
  'cognitivecomputations': 'Cognitive Computations',
  openrouter: 'OpenRouter',
  steelskull: 'SteelSkull',
  'tngtech': 'TNG Technology',
  'inclusionai': 'InclusionAI',
  'kwaipilot': 'KwaiPilot',
  'alfredpros': 'AlfredPros',
  'opengvlab': 'OpenGVLab',
  'shisa-ai': 'Shisa AI',
};

export function providerLabel(prefix: string): string {
  const key = prefix.toLowerCase();
  if (PROVIDER_LABELS[key]) return PROVIDER_LABELS[key]!;
  return prefix
    .split(/[-_]/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/** Normalise `data_use` / politique de données en enum fermé. */
export function mapDataPolicy(raw: unknown): DataPolicy {
  const v = String(raw ?? '').toLowerCase();
  if (!v) return 'unknown';
  if (/(zero[-_ ]?(retention|data)|zdr)/.test(v)) return 'zdr';
  if (/(no[-_ ]?train|not[-_ ]?train|no training|no-training)/.test(v)) return 'no_training';
  if (/(may[-_ ]?train|train|training|opt[-_ ]?in)/.test(v)) return 'may_train';
  return 'unknown';
}

/** Normalise l'exigence de carte bancaire. */
export function mapCardRequirement(signup: string | null | undefined, freeTier?: string): CardRequirement {
  const s = String(signup ?? '').toLowerCase();
  if (s === 'credit_card') return 'card_trial';
  if (s === 'no' || s === 'registration' || s === 'phone_verification' || s === 'email') return 'none';
  if (freeTier === 'truly_free') return 'none';
  return 'unknown';
}

/** Normalise le statut EEE/RGPD — inconnu sauf preuve explicite. */
export function mapEeaStatus(raw?: string | null): EeaStatus {
  const v = String(raw ?? '').toLowerCase();
  if (v === 'ok' || v === 'restricted' || v === 'personal_only_no_end_users') return v;
  return 'unknown';
}

export function truncate(input: string, max = 300): string {
  const s = (input ?? '').replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

export function toNumberOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function emptyProvider(slug: string, name: string, now: string): Provider {
  return {
    slug,
    name,
    type: 'API',
    website: null,
    base_url: null,
    free_tier: 'unknown',
    category: 'unknown',
    signup_requirement: 'unknown',
    openai_compatible: false,
    anonymous_key: false,
    needs: [],
    key_help_url: null,
    rate_limit: null,
    daily_limit: null,
    credits: null,
    credits_duration: null,
    verified: false,
    model_count: 0,
    status: 'unknown',
    verification_tier: 'verified_api',
    source_url: 'https://openrouter.ai/api/v1/models',
    checked_at: now,
    evidence_excerpt: '',
    data_policy: 'unknown',
    card_requirement: 'none',
    eea_status: 'unknown',
    expires_at: null,
  };
}
