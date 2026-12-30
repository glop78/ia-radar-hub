import type { Lang } from '../../packages/core/src/schema';

export interface FeedDef {
  id: string;
  name: string;
  url: string;
  lang: Lang;
  /** true = flux spécialisé IA (pas de filtrage par mots-clés). */
  aiNative: boolean;
  kind: 'rss' | 'youtube' | 'github';
  /** Renseigné = flux désactivé (bloqué côté source) ; la raison est journalisée dans health.json. */
  disabled?: string;
}

/** Tier 2 — blogs de laboratoires et médias spécialisés (EN). */
export const EN_FEEDS: FeedDef[] = [
  { id: 'openai_news', name: 'OpenAI', url: 'https://openai.com/news/rss.xml', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'deepmind_blog', name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'google_ai_blog', name: 'Google AI', url: 'https://blog.google/technology/ai/rss/', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'hf_blog', name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'nvidia_blog', name: 'NVIDIA', url: 'https://blogs.nvidia.com/feed/', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'aws_ml', name: 'AWS Machine Learning', url: 'https://aws.amazon.com/blogs/machine-learning/feed/', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'arxiv_cs_ai', name: 'arXiv cs.AI', url: 'https://rss.arxiv.org/rss/cs.AI', lang: 'en', aiNative: true, kind: 'rss' },
  { id: 'simon_willison', name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', lang: 'en', aiNative: false, kind: 'rss' },
  {
    id: 'mit_csail',
    name: 'MIT News — CSAIL',
    url: 'https://news.mit.edu/rss/topic/artificial-intelligence2',
    lang: 'en',
    aiNative: true,
    kind: 'rss',
    disabled: 'page HTML « Client Challenge » servie en HTTP 200 (protection anti-bot), aucun élément RSS',
  },
  { id: 'ml_mastery', name: 'Machine Learning Mastery', url: 'https://machinelearningmastery.com/feed/', lang: 'en', aiNative: true, kind: 'rss' },
  {
    id: 'import_ai',
    name: 'Import AI',
    url: 'https://importai.substack.com/feed',
    lang: 'en',
    aiNative: true,
    kind: 'rss',
    disabled: 'HTTP 403 sur les runners CI Azure (Substack bloque les IP datacenter)',
  },
];

/** Tier 2 — médias francophones (natifs FR). Les flux généralistes sont filtrés strictement. */
export const FR_FEEDS: FeedDef[] = [
  { id: 'actuia', name: 'ActuIA', url: 'https://actuia.com/feed/', lang: 'fr', aiNative: true, kind: 'rss' },
  { id: 'next_ink', name: 'Next.ink', url: 'https://next.ink/feed/free', lang: 'fr', aiNative: false, kind: 'rss' },
  { id: 'numerama', name: 'Numerama', url: 'https://www.numerama.com/feed/', lang: 'fr', aiNative: false, kind: 'rss' },
  {
    id: 'siecle_digital',
    name: 'Siècle Digital',
    url: 'https://siecledigital.fr/feed/',
    lang: 'fr',
    aiNative: false,
    kind: 'rss',
    disabled: 'HTTP 403 (protection anti-bot) y compris avec un User-Agent navigateur',
  },
  { id: 'korben', name: 'Korben', url: 'https://korben.info/feed', lang: 'fr', aiNative: false, kind: 'rss' },
];

/** Tier 2 — YouTube (titre + description uniquement, aucune transcription depuis le cloud). */
export const YOUTUBE_FEEDS: FeedDef[] = [
  { id: 'yt_openai', name: 'OpenAI (YouTube)', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCXZCJLdBC09xxGZ6gcdrc6A', lang: 'en', aiNative: true, kind: 'youtube' },
];

/** Tier 1 — releases GitHub suivies via .atom (sans quota d'API). */
export const GITHUB_REPOS: Array<{ repo: string; name: string }> = [
  { repo: 'anomalyco/opencode', name: 'OpenCode' },
  { repo: 'earendil-works/pi', name: 'Pi' },
  { repo: 'deepseek-ai/deepseek-harness', name: 'DeepSeek Harness' },
  { repo: 'NousResearch/hermes-agent', name: 'Hermes Agent' },
  { repo: 'codewhale-hq/Codewhale', name: 'CodeWhale' },
  { repo: 'aaif-goose/goose', name: 'Goose' },
  { repo: 'OpenHands/OpenHands', name: 'OpenHands' },
  { repo: 'cline/cline', name: 'Cline' },
  { repo: 'Kilo-Org/kilocode', name: 'Kilo Code' },
  { repo: 'Zoo-Code-Org/Zoo-Code', name: 'Zoo Code' },
  { repo: 'QwenLM/qwen-code', name: 'Qwen Code' },
  { repo: 'openai/codex', name: 'Codex CLI' },
  { repo: 'cheaper-inference/OmniRoute', name: 'OmniRoute' },
];

/** Mots-clés pour les flux généralistes — matching par frontières de mots Unicode. */
export const AI_KEYWORDS_FR = [
  'intelligence artificielle', 'ia', 'llm', 'gpt', 'chatgpt', 'claude', 'gemini', 'deepseek', 'mistral',
  'qwen', 'llama', 'openai', 'anthropic', 'open source', 'open-source', 'open weights', 'open-weight',
  'agent', 'agents', 'mcp', 'prompt', 'rag', 'token', 'tokens', 'inférence', 'inference', 'gpu',
  'nvidia', 'fine-tuning', 'entraînement', 'modèle', 'modèles', 'générative', 'génératif',
  'machine learning', 'réseau de neurones', 'modèle de langage', 'modèles de langage',
];

export const AI_KEYWORDS_EN = [
  'ai', 'artificial intelligence', 'llm', 'gpt', 'chatgpt', 'claude', 'gemini', 'deepseek', 'mistral',
  'qwen', 'llama', 'openai', 'anthropic', 'open source', 'open-source', 'open weights', 'open-weight',
  'agent', 'agents', 'mcp', 'prompt', 'rag', 'token', 'tokens', 'inference', 'gpu', 'nvidia',
  'fine-tuning', 'model', 'models', 'generative', 'machine learning', 'neural network',
  'large language model', 'language model',
];

/** Mots-clés « forts » : suffisent seuls dans le titre d'un flux généraliste. */
export const STRONG_KEYWORDS_FR = [
  'intelligence artificielle', 'ia', 'llm', 'gpt', 'chatgpt', 'claude', 'gemini', 'deepseek', 'mistral',
  'qwen', 'llama', 'openai', 'anthropic', 'open weights', 'open-weight', 'machine learning',
  'réseau de neurones', 'modèle de langage', 'modèles de langage', 'générative', 'génératif',
];

export const STRONG_KEYWORDS_EN = [
  'ai', 'artificial intelligence', 'llm', 'gpt', 'chatgpt', 'claude', 'gemini', 'deepseek', 'mistral',
  'qwen', 'llama', 'openai', 'anthropic', 'open weights', 'open-weight', 'machine learning',
  'neural network', 'large language model', 'language model', 'generative', 'agentic',
];

/** Normalise (minuscules, sans accents) pour un matching insensible à la casse/diacritiques. */
function normalizeForMatch(input: string): string {
  return input.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface CompiledKeyword {
  key: string;
  re: RegExp;
}

function compileKeywords(list: string[]): CompiledKeyword[] {
  return list.map((raw) => {
    const key = normalizeForMatch(raw);
    return { key, re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(key)}(?![\\p{L}\\p{N}])`, 'u') };
  });
}

const COMPILED: Record<Lang, { all: CompiledKeyword[]; strong: Set<string> }> = {
  fr: { all: compileKeywords(AI_KEYWORDS_FR), strong: new Set(STRONG_KEYWORDS_FR.map(normalizeForMatch)) },
  en: { all: compileKeywords(AI_KEYWORDS_EN), strong: new Set(STRONG_KEYWORDS_EN.map(normalizeForMatch)) },
};

/** Retourne les mots-clés distincts réellement présents (frontières de mots Unicode). */
export function matchedAiKeywords(text: string, lang: Lang): string[] {
  const hay = normalizeForMatch(text);
  const out: string[] = [];
  for (const kw of COMPILED[lang].all) {
    if (kw.re.test(hay)) out.push(kw.key);
  }
  return out;
}

/** true si au moins un mot-clé IA est présent comme mot entier (« familial », « faille » exclus). */
export function matchesAiKeywords(text: string, lang: Lang): boolean {
  return matchedAiKeywords(text, lang).length > 0;
}

/**
 * Filtre strict des flux généralistes (Numerama, Korben, Next.ink) :
 * au moins 1 mot-clé IA fort dans le TITRE, ou au moins 2 mots-clés distincts dans titre+chapô.
 */
export function passesGeneralistFilter(title: string, excerpt: string, lang: Lang): boolean {
  const hay = `${title} ${excerpt ?? ''}`;
  const all = new Set(matchedAiKeywords(hay, lang));
  if (all.size === 0) return false;
  const strong = COMPILED[lang].strong;
  const inTitle = matchedAiKeywords(title, lang).some((k) => strong.has(k));
  return inTitle || all.size >= 2;
}

/** Exclut les entrées automatisées (exports de catalogue, miroirs) sans valeur éditoriale. */
export function isAutomatedNoise(title: string): boolean {
  return /exportation\s+du\s+catalogue\s+omniroute\s+radar|catalog\s+export/i.test(title);
}
