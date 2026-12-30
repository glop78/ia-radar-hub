export interface Harness {
  name: string;
  category: 'CLI' | 'IDE' | 'Extension' | 'Desktop' | 'Cloud';
  status: 'active' | 'archived' | 'stagnant';
  /** Accès gratuit / BYOK constaté fin 2026 (formulation prudente, sans chiffre inventé). */
  freeAccess: string;
  statusNote: string;
  url: string;
  /** Dépôt suivi par le pipeline (release .atom) le cas échéant. */
  repo?: string;
}

/**
 * Matrice des harnais IA actifs / archivés fin 2026.
 * Sources : dépôts GitHub suivis par le pipeline + annonces de fin de support
 * listées dans .agent/SOURCES_VERIFIED.json. Aucune métrique inventée.
 */
export const HARNESSES: Harness[] = [
  {
    name: 'OpenCode',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK vers provider gratuit ou local',
    statusNote: 'Suivi actif par le pipeline (releases GitHub)',
    url: 'https://github.com/anomalyco/opencode',
    repo: 'anomalyco/opencode',
  },
  {
    name: 'Pi',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/earendil-works/pi',
    repo: 'earendil-works/pi',
  },
  {
    name: 'DeepSeek Harness',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit, optimisé pour l’API DeepSeek (off-peak moins cher)',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/deepseek-ai/deepseek-harness',
    repo: 'deepseek-ai/deepseek-harness',
  },
  {
    name: 'WorkBuddy / CodeBuddy',
    category: 'Cloud',
    status: 'active',
    freeAccess: 'Plan Free avec crédits mensuels ; promo 1214 jusqu’au 31 déc. 2026',
    statusNote: 'Interface web + CLI, artefacts intégrés',
    url: 'https://www.workbuddy.ai',
  },
  {
    name: 'Cline',
    category: 'Extension',
    status: 'active',
    freeAccess: 'Extension VS Code gratuite, BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/cline/cline',
    repo: 'cline/cline',
  },
  {
    name: 'Kilo Code',
    category: 'Extension',
    status: 'active',
    freeAccess: 'Extension VS Code gratuite, BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/Kilo-Org/kilocode',
    repo: 'Kilo-Org/kilocode',
  },
  {
    name: 'Zoo Code',
    category: 'Extension',
    status: 'active',
    freeAccess: 'Extension gratuite, BYOK',
    statusNote: 'Successeur de Roo Code (archivé le 15 mai 2026)',
    url: 'https://github.com/Zoo-Code-Org/Zoo-Code',
    repo: 'Zoo-Code-Org/Zoo-Code',
  },
  {
    name: 'Codex CLI',
    category: 'CLI',
    status: 'active',
    freeAccess: 'CLI open source, BYOK (le login ChatGPT payant n’est pas gratuit)',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/openai/codex',
    repo: 'openai/codex',
  },
  {
    name: 'Claude Code',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Abonnement ou facturation API (pas d’offre gratuite permanente)',
    statusNote: 'Produit commercial actif',
    url: 'https://www.anthropic.com/claude-code',
  },
  {
    name: 'Hermes Agent',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/NousResearch/hermes-agent',
    repo: 'NousResearch/hermes-agent',
  },
  {
    name: 'CodeWhale',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/codewhale-hq/Codewhale',
    repo: 'codewhale-hq/Codewhale',
  },
  {
    name: 'Goose',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/aaif-goose/goose',
    repo: 'aaif-goose/goose',
  },
  {
    name: 'OpenHands',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source), BYOK ; version cloud payante',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/OpenHands/OpenHands',
    repo: 'OpenHands/OpenHands',
  },
  {
    name: 'Zed',
    category: 'IDE',
    status: 'active',
    freeAccess: 'Éditeur gratuit, panneau agent avec BYOK',
    statusNote: 'Éditeur actif',
    url: 'https://zed.dev',
  },
  {
    name: 'Qwen Code',
    category: 'CLI',
    status: 'active',
    freeAccess: 'Gratuit (open source) ; le login OAuth gratuit a pris fin le 15 avr. 2026',
    statusNote: 'Releases suivies par le pipeline',
    url: 'https://github.com/QwenLM/qwen-code',
    repo: 'QwenLM/qwen-code',
  },
  {
    name: 'Roo Code',
    category: 'Extension',
    status: 'archived',
    freeAccess: 'Dépôt archivé le 15 mai 2026',
    statusNote: 'Remplacé par Zoo Code',
    url: 'https://github.com/Zoo-Code-Org/Zoo-Code',
  },
  {
    name: 'Continue',
    category: 'Extension',
    status: 'stagnant',
    freeAccess: 'Passé en lecture seule en juin 2026',
    statusNote: 'Développement interrompu',
    url: 'https://github.com/continuedev/continue',
  },
  {
    name: 'Aider',
    category: 'CLI',
    status: 'stagnant',
    freeAccess: 'Open source, BYOK',
    statusNote: 'Rythme de sorties ralenti — vérifier les releases avant adoption',
    url: 'https://github.com/Aider-AI/aider',
  },
  {
    name: 'Gemini CLI (login gratuit)',
    category: 'CLI',
    status: 'archived',
    freeAccess: 'Login gratuit arrêté le 18 juin 2026',
    statusNote: 'Remplacé par Antigravity CLI',
    url: 'https://github.com/google-gemini/gemini-cli',
  },
];
