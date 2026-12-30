import type { ModelOffer } from '@/data/types';
import { envKeyFor, baseUrlFor } from './snippets';
import { parseLimits } from './format';

export interface GeneratorOptions {
  primaryId: string;
  fallbackIds: string[];
  includeOllama: boolean;
  includeZdrOnly: boolean;
  minContext: number;
}

export function defaultGeneratorOptions(models: ModelOffer[]): GeneratorOptions {
  const eligible = models
    .filter((m) => m.status === 'active' && m.pricing.is_free && m.card_requirement === 'none' && m.tools)
    .sort((a, b) => b.quality_score - a.quality_score || a.id.localeCompare(b.id));
  // Cascade par défaut : 1 modèle maximum par fournisseur (primaire + 2 replis distincts).
  const seen = new Set<string>();
  const picked: ModelOffer[] = [];
  for (const m of eligible) {
    const key = m.provider_slug || m.provider;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(m);
    if (picked.length >= 3) break;
  }
  const primary = picked[0]?.id ?? models[0]?.id ?? '';
  const fallbacks = picked.slice(1, 3).map((m) => m.id);
  return { primaryId: primary, fallbackIds: fallbacks, includeOllama: true, includeZdrOnly: false, minContext: 32_000 };
}

/** Modèles candidats respectant les contraintes du générateur. */
export function candidateModels(models: ModelOffer[], opts: Pick<GeneratorOptions, 'includeZdrOnly' | 'minContext'>): ModelOffer[] {
  return models
    .filter((m) => {
      if (m.status !== 'active' || !m.pricing.is_free) return false;
      if (m.card_requirement !== 'none') return false;
      if (opts.includeZdrOnly && m.data_policy !== 'zdr' && m.data_policy !== 'no_training') return false;
      if (opts.minContext > 0 && (m.context_tokens ?? 0) < opts.minContext) return false;
      return true;
    })
    .sort((a, b) => b.quality_score - a.quality_score);
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

/** Sélection dans l'ordre exact de la cascade (primaire puis replis). */
function selectOrdered(models: ModelOffer[], opts: GeneratorOptions): ModelOffer[] {
  const byId = new Map(models.map((m) => [m.id, m]));
  return [opts.primaryId, ...opts.fallbackIds]
    .map((id) => byId.get(id))
    .filter((m): m is ModelOffer => Boolean(m));
}

function modelName(m: ModelOffer): string {
  return m.slug.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || m.id.replace(/[^a-zA-Z0-9._-]+/g, '-');
}

/** Construit litellm_config.yaml (cascade + garde-fous DeepSeek V4.1 Flash 1214). */
export function buildLiteLlmConfig(models: ModelOffer[], opts: GeneratorOptions): string {
  const selected = selectOrdered(models, opts);
  const lines: string[] = [
    '# litellm_config.yaml — généré par AI Radar Hub (0 €, sans carte bancaire)',
    '# Les clés restent dans vos variables d’environnement (jamais dans ce fichier).',
    '# Modèles : offres actives sans carte, sélectionnées dans le snapshot courant.',
    '',
    'model_list:',
  ];

  if (selected.length === 0) {
    lines.push('  # Aucun modèle sélectionné : activez au moins un modèle dans le générateur.');
  }

  for (const m of selected) {
    const limits = parseLimits(m.rate_limit, m.daily_limit);
    const rpm = limits.rpm ? Number(limits.rpm.replace(/[^0-9.]/g, '')) : NaN;
    lines.push(`  - model_name: ${yamlString(modelName(m))}`);
    lines.push('    litellm_params:');
    lines.push(`      model: ${yamlString(`openai/${m.id}`)}`);
    lines.push(`      api_base: ${yamlString(baseUrlFor(m))}`);
    lines.push(`      api_key: ${yamlString(`os.environ/${envKeyFor(m.provider_slug)}`)}`);
    if (Number.isFinite(rpm) && rpm > 0) lines.push(`      rpm: ${Math.floor(rpm)}`);
    lines.push(`      timeout: 60`);
    lines.push(`    model_info:`);
    lines.push(`      provider: ${yamlString(m.provider)}`);
    lines.push(`      context_window: ${m.context_tokens ?? 32000}`);
    lines.push(`      supports_function_calling: ${m.tools}`);
    lines.push(`      quota_documente: ${yamlString(m.rate_limit ?? 'non publié')}`);
    lines.push(`      verification: ${yamlString(`${m.verification_tier} · ${m.source_url}`)}`);
  }

  if (opts.includeOllama) {
    lines.push('  # Repli local hors-ligne — adapter au modèle réellement installé (ollama list)');
    lines.push('  - model_name: "ollama-local"');
    lines.push('    litellm_params:');
    lines.push('      model: "ollama/llama3.2"');
    lines.push('      api_base: "http://localhost:11434"');
  }

  lines.push('');
  lines.push('litellm_settings:');
  lines.push('  drop_params: true');
  lines.push('  request_timeout: 60');
  lines.push('  num_retries: 1');
  lines.push('');
  lines.push('router_settings:');
  lines.push('  routing_strategy: "simple-shuffle"');
  lines.push('  num_retries: 1');
  lines.push('  timeout: 60');
  if (selected.length > 1) {
    const primary = modelName(selected[0]!);
    const fallbacks = selected.slice(1).map(modelName);
    lines.push('  fallbacks:');
    lines.push(`    - ${yamlString(primary)}: [${fallbacks.map(yamlString).join(', ')}]`);
  }
  lines.push('');
  lines.push('# ------------------------------------------------------------------');
  lines.push('# Garde-fous DeepSeek-V4.1-Flash-1214 (retours terrain déc. 2026)');
  lines.push('# 1) Épingler le checkpoint 1214 : l’alias API deepseek-flash est muable.');
  lines.push('# 2) Mode thinking multi-tours : renvoyer reasoning_content avec les');
  lines.push('#    messages assistant/tool_calls, sinon HTTP 400 chez certains clients.');
  lines.push('# 3) Paramètres recommandés : temperature 1.0, top_p 1.0, contexte 1M.');
  lines.push('# 4) Fenêtres off-peak (~50 % moins cher, ~80 % de la semaine) :');
  lines.push('#    hors 01:00–04:00 et 06:00–10:00 UTC en semaine.');
  lines.push('# ------------------------------------------------------------------');
  return `${lines.join('\n')}\n`;
}

/** JSON de routage compatible free-llm-proxy-router / OmniRoute. */
export function buildRouterJson(models: ModelOffer[], opts: GeneratorOptions): string {
  const selected = selectOrdered(models, opts);
  const payload = {
    version: 1,
    generated_at: new Date().toISOString(),
    strategy: 'priority-fallback',
    cost_policy: 'free-only',
    note: 'Généré par AI Radar Hub. Les clés restent côté serveur via variables d’environnement.',
    models: selected.map((m, i) => ({
      priority: i + 1,
      id: m.id,
      provider: m.provider,
      provider_slug: m.provider_slug,
      base_url: baseUrlFor(m),
      api_key_env: envKeyFor(m.provider_slug),
      context_length: m.context_tokens,
      max_output_tokens: m.max_output ?? null,
      supports_tools: m.tools,
      supports_vision: m.vision,
      supports_reasoning: m.reasoning,
      rate_limit: m.rate_limit ?? null,
      daily_limit: m.daily_limit ?? null,
      source_url: m.source_url,
      checked_at: m.checked_at,
    })),
    fallback: opts.includeOllama ? { provider: 'ollama', base_url: 'http://localhost:11434', model: 'llama3.2' } : null,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** AGENTS.md minimal (< 100 lignes) à déposer à la racine d'un dépôt. */
export function buildAgentsMd(models: ModelOffer[], opts: GeneratorOptions): string {
  const selected = selectOrdered(models, opts).slice(0, 4);
  const lines: string[] = [
    '# AGENTS.md — règles agents (généré par AI Radar Hub)',
    '',
    '## Stack autorisée (gratuite, sans carte bancaire)',
    '| Rôle | Modèle | Contexte | Outils |',
    '| --- | --- | --- | --- |',
  ];
  for (const [i, m] of selected.entries()) {
    lines.push(
      `| ${i === 0 ? 'Primaire' : `Repli ${i}`} | \`${m.id}\` | ${m.context_tokens ? `${Math.round(m.context_tokens / 1000)} K` : 'n.d.'} | ${m.tools ? 'oui' : 'non'} |`,
    );
  }
  if (selected.length === 0) lines.push('| Primaire | à sélectionner | — | — |');
  lines.push(
    '',
    '## Invariants',
    '- 0 € strict : aucune carte bancaire, aucun abonnement, aucune API payante.',
    '- Aucun secret dans le dépôt : tout passe par `.env` ou les secrets CI.',
    '- Vérifier `quota_documente` avant tout usage intensif ; respecter 429 avec backoff.',
    '- Ne jamais coller de données personnelles dans un prompt vers un modèle `may_train`.',
    '- Anti-boucle : 2 tentatives maximum sur une même erreur, puis contournement documenté.',
    '- Toute affirmation factuelle doit citer `source_url` et `checked_at` du snapshot.',
    '',
    '## Conventions de travail',
    '- Lire `memory-bank/activeContext.md` avant de commencer.',
    '- Mettre à jour `memory-bank/activeContext.md` après chaque tâche significative.',
    '- Fichiers modulaires (< 350 lignes), TypeScript strict, aucune ellipse « // ... ».',
    '- Pas de `innerHTML` sur du contenu externe ; valider les entrées avec Zod.',
    '',
    '## Commandes utiles',
    '```bash',
    'pnpm run typecheck && pnpm run test && pnpm run build',
    '```',
    '',
    '## Rappels modèles',
    '- DeepSeek V4.1 Flash 1214 : renvoyer `reasoning_content` en multi-tours (sinon HTTP 400).',
    '- Fenêtres off-peak DeepSeek : hors 01:00–04:00 et 06:00–10:00 UTC en semaine.',
    '- Repli hors-ligne : Ollama local (`http://localhost:11434`).',
    '',
  );
  return lines.join('\n');
}

/** Memory bank minimale (3 fichiers courts). */
export function buildMemoryBank(models: ModelOffer[], opts: GeneratorOptions): Record<string, string> {
  const selected = selectOrdered(models, opts);
  const primary = selected[0];
  return {
    'memory-bank/projectbrief.md': `# Project Brief\n\n- Objectif : livrer un projet à coût 0 € avec des modèles gratuits vérifiés.\n- Modèle primaire : ${primary ? `\`${primary.id}\` (${primary.provider})` : 'à définir'}.\n- Contrainte : aucune carte bancaire, aucun secret dans le dépôt.\n- Source des données : snapshot AI Radar Hub (vérifier \`checked_at\`).\n`,
    'memory-bank/activeContext.md': `# Active Context\n\n- État : initialisé par le générateur AI Radar Hub.\n- Modèles configurés : ${selected.map((m) => `\`${m.id}\``).join(', ') || 'aucun'}.\n- Repli local : ${opts.includeOllama ? 'Ollama (http://localhost:11434)' : 'désactivé'}.\n- Prochaine étape : implémenter la première fonctionnalité, puis mettre à jour ce fichier.\n`,
    'memory-bank/systemPatterns.md': `# System Patterns\n\n- Cascade : primaire -> repli(s) -> Ollama local.\n- Clés API : variables d'environnement uniquement (voir \`.env.example\`).\n- Erreurs : 429/402 -> retry borné puis bascule sur le repli.\n- Validation : schémas Zod en frontière d'entrée.\n`,
  };
}
