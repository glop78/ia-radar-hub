import type { ModelOffer } from '@/data/types';

export interface Snippet {
  id: string;
  label: string;
  language: string;
  hint: string;
  code: string;
}

export function envKeyFor(providerSlug: string): string {
  return `${providerSlug.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}_API_KEY`;
}

export function baseUrlFor(m: ModelOffer): string {
  return m.base_url ?? 'https://<base-url-du-fournisseur>/v1';
}

function apiKeyExpr(m: ModelOffer): string {
  return `os.environ/${envKeyFor(m.provider_slug)}`;
}

/** 6 snippets prêts à copier, dérivés des seules données vérifiées du modèle. */
export function buildSnippets(m: ModelOffer): Snippet[] {
  const base = baseUrlFor(m);
  const env = envKeyFor(m.provider_slug);
  const modelId = m.id;
  const endpoint = `${base.replace(/\/+$/, '')}/chat/completions`;
  const hasBase = Boolean(m.base_url);

  const curl = `curl -s ${endpoint} \\
  -H "Authorization: Bearer $${env}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${modelId}",
    "messages": [
      { "role": "user", "content": "Réponds en une phrase : que vaut ce modèle ?" }
    ],
    "max_tokens": 256
  }'`;

  const ts = `// Node 20+ / navigateur — aucune dépendance
const res = await fetch('${endpoint}', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.${env}}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    model: '${modelId}',
    messages: [{ role: 'user', content: 'Bonjour !' }],
    max_tokens: 256,
  }),
});
if (!res.ok) throw new Error(\`HTTP \${res.status}: \${await res.text()}\`);
const json = await res.json();
console.log(json.choices?.[0]?.message?.content);`;

  const py = `import os
from openai import OpenAI

client = OpenAI(
    base_url="${base}",
    api_key=os.environ["${env}"],
)

resp = client.chat.completions.create(
    model="${modelId}",
    messages=[{"role": "user", "content": "Bonjour !"}],
    max_tokens=256,
)
print(resp.choices[0].message.content)`;

  const opencode = `// opencode.json — exemple à adapter à votre version d'OpenCode
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "${m.provider_slug}": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "${m.provider}",
      "options": {
        "baseURL": "${base}",
        "apiKey": "{env:${env}}"
      },
      "models": {
        "${modelId}": {
          "name": "${m.name.replace(/"/g, '\\"')}",
          "limit": { "context": ${m.context_tokens ?? 32000}, "output": ${m.max_output ?? 4096} }
        }
      }
    }
  }
}`;

  const pi = `# Pi — variables d'environnement (adapter au format de votre version)
# Le modèle reste appelé via une API compatible OpenAI.
export ${env}="sk-..."
export OPENAI_BASE_URL="${base}"
# Puis dans Pi, sélectionnez le modèle :
#   ${modelId}
# Rappel : ${m.rate_limit ?? 'aucune limite publiée'}${m.daily_limit ? ` · ${m.daily_limit}` : ''}`;

  const litellm = `# litellm_config.yaml — extrait
model_list:
  - model_name: ${m.slug.replace(/[^a-zA-Z0-9._-]/g, '-')}
    litellm_params:
      model: openai/${modelId}
      api_base: ${base}
      api_key: ${apiKeyExpr(m)}
      # quota documenté : ${m.rate_limit ?? 'non publié'}${m.daily_limit ? ` · ${m.daily_limit}` : ''}`;

  return [
    { id: 'curl', label: 'cURL', language: 'bash', hint: hasBase ? 'Endpoint vérifié dans la source' : 'Remplacer <base-url-du-fournisseur>', code: curl },
    { id: 'ts', label: 'TypeScript', language: 'ts', hint: 'fetch natif, zéro dépendance', code: ts },
    { id: 'python', label: 'Python', language: 'python', hint: 'SDK OpenAI compatible', code: py },
    { id: 'opencode', label: 'OpenCode', language: 'json', hint: 'opencode.json — exemple', code: opencode },
    { id: 'pi', label: 'Pi', language: 'bash', hint: 'variables d’environnement', code: pi },
    { id: 'litellm', label: 'LiteLLM', language: 'yaml', hint: 'litellm_config.yaml — extrait', code: litellm },
  ];
}
