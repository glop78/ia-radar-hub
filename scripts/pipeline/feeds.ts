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
  { id: 'import_ai', name: 'Import AI', url: 'https://importai.substack.com/feed', lang: 'en', aiNative: true, kind: 'rss' },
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

/** Mots-clés stricts pour les flux généralistes (FR). */
export const AI_KEYWORDS_FR = [
  'intelligence artificielle', 'ia generative', 'ia générative', 'llm', 'gpt', 'chatgpt', 'claude',
  'gemini', 'deepseek', 'mistral', 'qwen', 'llama', 'open source', 'open-source', 'open weights',
  'agent', 'agents', 'mcp', 'prompt', 'rag', 'token', 'tokens', 'inférence', 'inference', 'gpu',
  'nvidia', 'fine-tuning', 'entraînement', 'modele', 'modèle', 'ia ', ' ia', "l'ia", "d'ia",
];

export const AI_KEYWORDS_EN = [
  'llm', 'gpt', 'chatgpt', 'claude', 'gemini', 'deepseek', 'mistral', 'qwen', 'llama', 'open source',
  'open-source', 'open weights', 'agent', 'agents', 'mcp', 'prompt', 'rag', 'token', 'inference',
  'gpu', 'nvidia', 'fine-tuning', 'model', 'ai ', ' ai', 'artificial intelligence', 'machine learning',
];

export function matchesAiKeywords(text: string, lang: Lang): boolean {
  const hay = ` ${text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')} `;
  const list = (lang === 'fr' ? AI_KEYWORDS_FR : AI_KEYWORDS_EN).map((k) =>
    k.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
  );
  return list.some((k) => hay.includes(k));
}
