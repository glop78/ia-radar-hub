# PLAN — AI Radar Hub (figé le 2026-12-30)

## 1. Objectif
Tableau de bord 0 € des gratuités/quota/promos/actu IA. 3 modes : edge (Cloudflare) / static (GitHub Pages, preview) / dev.
Front unique React 19 + Vite + Tailwind v4, bascule runtime auto via sonde `/api/health`.

## 2. Arborescence cible
```
/workspace
├─ CODEBUDDY.md, AGENTS.md, README.md, LICENSE, MANIFEST.json, package.json, tsconfig.json, vite.config.ts
├─ index.html, public/{data/*.json, manifest.webmanifest, sw.js, favicon.svg, og.svg, _headers, robots.txt}
├─ src/
│  ├─ main.tsx, App.tsx, styles.css (tokens OKLCH @theme)
│  ├─ lib/{api.ts, mode.ts, search.ts, prefs.ts, format.ts, security.ts}
│  ├─ components/{Shell, Sidebar, CommandPalette, ThemeToggle, Drawer, KpiCard, Sparkline, Snippet, Toast, ErrorBoundary, Skeletons}.tsx
│  ├─ modules/{M1Overview, M2Free, M3News, M4Alerts, M5Compare, M6Generator, M7Status, Admin}.tsx
│  └─ test/*.test.ts
├─ packages/core/src/{schema.ts, types.ts, security.ts, scoring.ts, dedup.ts, cluster.ts, providers.ts}
├─ scripts/pipeline/{index.ts, fetch.ts, sources/*.ts, build-snapshot.ts, alerts.ts, llm.ts}
├─ cloudflare/{wrangler.jsonc, migrations/0001_init.sql, src/{worker.ts, db.ts, auth.ts, cache.ts, rss.ts, admin.ts}}
├─ .github/workflows/{radar-sync.yml, deploy-cloudflare.yml, deploy-gh-pages.yml, keepalive.yml}
├─ local-collector/{collect.mjs, README.md}
├─ server/preview-proxy.ts
├─ docs/{ARCHITECTURE.md, SOURCES_AND_LIMITS.md, CUSTOMIZATION.md, DEPLOY_ALTERNATIVES.md}
└─ .agent/{state.json, STATE_MACHINE.md, PLAN.md, WORKLOG.md, HANDOFF.md, SOURCES_VERIFIED.json}
```

## 3. Modèle de données partagé (Zod, `packages/core/src/schema.ts`)
```ts
VerificationTier = 'verified_api'|'official_rss'|'community_feed'|'web_lead'|'local_probe'
DataPolicy = 'zdr'|'no_training'|'may_train'|'unknown'
CardRequirement = 'none'|'one_time_deposit'|'card_trial'|'user_pays'|'in_app_only'|'unknown'
EeaStatus = 'ok'|'personal_only_no_end_users'|'restricted'|'unknown'

ModelOffer = {
  id, slug, name, provider, provider_slug, base_url?, context_tokens, max_output?,
  modalities: string[], tools: bool, vision: bool, reasoning: bool, structured_output: bool,
  pricing: { prompt_per_mtok, completion_per_mtok, is_free: bool },
  rate_limit?: string, daily_limit?: string, credits?: string,
  verification_tier, source_url, checked_at, evidence_excerpt,
  data_policy, card_requirement, eea_status, expires_at: string|null,
  quality_score: 0..100, tags: string[], status: 'active'|'degraded'|'dead'|'unknown',
  first_seen, last_changed
}
Provider = { slug, name, type, website, base_url?, free_tier, category, signup_requirement,
  openai_compatible, needs: string[], anonymous_key: bool, key_help_url?, rate_limit?, daily_limit?,
  credits?, credits_duration?, verified, source_url, checked_at, eea_status, card_requirement,
  data_policy, model_count, status }
NewsItem = { id, title, url, source, source_kind: 'rss'|'api'|'social'|'youtube'|'github',
  published_at, excerpt, summary_fr?, tags: string[], cluster_id, score, lang, verification_tier }
Alert = { id, kind: 'promo'|'added'|'removed'|'price_drop'|'outage'|'terms', severity: 'info'|'warn'|'crit',
  title, detail, entity_ref, created_at, expires_at? }
ChangeEntry = { id, date, kind, entity_ref, before?, after?, source_url }
Snapshot = { meta: { generated_at, reference_date, source_count, ok_count, fail_count, mode }, models, providers, news, alerts, changelog }
```

## 4. SQL D1 (migration 0001) + FTS5
Tables : `providers(slug PK, ...)`, `models(id PK, provider_slug FK, ... json tags)`, `news(id PK, ...)`, `alerts`, `changelog`, `source_runs(id PK, source, ok, http_status, ms, items, error, ran_at)`, `kv(key PK, value, updated_at)`.
Index : `models(provider_slug)`, `models(is_free)`, `models(quality_score DESC)`, `models(expires_at)`, `models(status)`, `news(published_at DESC)`, `news(cluster_id)`, `alerts(created_at DESC)`.
FTS5 : `models_fts(name, provider, tags, content='models', content_rowid='rowid')` + triggers `ai/ad/au` de synchro. `news_fts(title, excerpt, summary_fr)` idem.
Écriture snapshot : `db.batch([...])` — 1 aller-retour (DELETE/INSERT ou UPSERT) dans une transaction batch.

## 5. API edge (Hono, `cloudflare/src/worker.ts`)
- `GET /api/health` -> `{ok, version, db, generated_at}` (cache 30 s)
- `GET /api/overview` -> KPIs + top picks par usage + radar express + santé stack
- `GET /api/providers?q=&eea=&free=`
- `GET /api/models?q=&free=1&tools=1&vision=1&reasoning=1&min_ctx=&no_card=1&eea=ok&sort=quality|context|recent&limit=&offset=`
- `GET /api/free-models.json` -> format compatible OmniRoute/free-llm-proxy-router `{object:'list', data:[{id, object:'model', owned_by, context_length, ...}]}`
- `GET /api/news?tag=&source=&q=&limit=`, `GET /api/changelog?days=`
- `GET /api/state` -> dernier `source_runs` + quotas estimés
- `POST /api/ingest` (Bearer constant-time) -> valide `Snapshot` Zod -> `db.batch()` upsert -> recalcule alertes/diff -> invalide cache
- `GET /rss.xml` (flux filtré), `GET /img/*` (proxy cache R2 anti-hotlink, allowlist domaines)
- `/api/admin/*` : JWT Cloudflare Access (JWKS, aud, exp, fail-closed) -> stats runs, force sync, logs
- En-têtes : `Cache-Control`, `ETag`, CSP stricte, nosniff, Referrer-Policy, Permissions-Policy.

## 6. Pipeline (`scripts/pipeline/`)
Déterministe, 0 LLM par défaut.
- Tier 1 : OpenRouter `/api/v1/models` (+ endpoints santé), Free-LLM `catalog.json`, ClawLabsAI `models.json`, models.dev `api.json`, LiteLLM prices, Epoch AI csv (échantillon), HF API, GitHub Releases `.atom` (14 harnais), HN Algolia.
- Tier 2 : RSS labos (OpenAI, DeepMind, Google AI, HF, NVIDIA, AWS ML, arXiv cs.AI), Bluesky/Mastodon RSS, YouTube RSS (titre+desc).
- Tier 3 optionnel (désactivé si clé absente) : Google News RSS, Keenable, Tavily, Firecrawl, Exa, Jina Reader ; synthèse LLM JSON strict zéro outil.
- Sécurité : `safeFetch` anti-SSRF + timeout 10 s + cap 8 Mo + UA explicite ; parsing XML via `fast-xml-parser` (pas d'entités externes) ; `sanitizeUrl` http/https.
- Sortie : `public/data/{models,providers,news,alerts,changelog,meta}.json` + diff vs snapshot précédent -> alertes + changelog.
- Fallback hors-ligne : si 0 source OK -> conserve le snapshot précédent, marque `meta.degraded=true` (jamais de fausses données).

## 7. Design system OKLCH (`src/styles.css`, `@theme`)
Dark « Obsidian Technical » (défaut) / Light « Paper Engineering », parité WCAG AA.
```
--bg: oklch(0.145 0.012 265)      --surface: oklch(0.185 0.014 265)   --line: oklch(0.30 0.015 265)
--fg: oklch(0.95 0.006 265)       --muted: oklch(0.68 0.012 265)
--ok: oklch(0.72 0.15 155)        --warn: oklch(0.78 0.14 75)         --crit: oklch(0.66 0.19 25)
--tech: oklch(0.75 0.12 215)      --accent: oklch(0.72 0.13 155)
```
Light : `--bg: oklch(0.975 0.006 95)`, `--surface: oklch(0.995 0.004 95)`, `--fg: oklch(0.20 0.015 265)`, `--line: oklch(0.86 0.01 95)`.
Typos : `Space Grotesk` (display) + `Inter` (UI) + `JetBrains Mono` (données). `tabular-nums` sur quotas/prix/dates.
Anti-slop : pas de dégradé indigo-violet, pas de glow, bordures hairline 1px, radius 6–10 px, densité 7.
Dials : DESIGN_VARIANCE=6, MOTION_INTENSITY=5, VISUAL_DENSITY=7. `prefers-reduced-motion` respecté.

## 8. Modules front
- M1 `/` : Bento (statut collecte, KPI + sparkline, Top picks par usage, Radar express, santé stack).
- M2 `/gratuits` : TanStack Table v8 + cartes, facettes (Sans CB, Dépôt unique, Essai, In-app, ZDR, EEE-RGPD, Tools, Vision, Reasoning, Contexte, Compat, Niveau vérif), drawer + snippets (curl/OpenAI SDK/OpenCode/Pi/LiteLLM), comparateur 4 modèles.
- M3 `/actus` : fil dédupliqué/clusterisé, résumé FR, tags, lu/favori/masqué, drawer, export OPML/RSS.
- M4 `/alertes` : timeline promos/ajouts/baisses/coupures/CGU, compte à rebours, diff quotidien, configurateur + testeur ntfy/Telegram/Discord/Webhook.
- M5 `/comparateur` : Recharts (Qualité × Contexte, évolution gratuités), matrice harnais actifs/archivés.
- M6 `/generateur` : configs 1-clic (litellm_config.yaml + fallback Ollama + garde HTTP 400 reasoning_content DeepSeek 1214, free-llm-proxy-router/OmniRoute, AGENTS.md <100 lignes + memory-bank/, free-models.json).
- M7 `/statut` : santé sources, quotas Cloudflare estimés, export/import JSON, vue /admin.

## 9. Sources mortes (blacklist, ne pas coder)
Reddit direct, X/Twitter direct, Nitter/XCancel, RSS.app, transcriptions YouTube depuis IP cloud (-> local-collector), Brave Search API. Services retirés : GitHub Models (30/07/2026), Roo Code (archivé -> Zoo Code), Continue (lecture seule), Qwen OAuth gratuit, Gemini CLI login gratuit, Cerebras 1M/j permanent, Mistral Experiment API (402).

## 10. Décisions figées
- D1 : `pnpm` comme gestionnaire de paquets.
- D2 : Tailwind v4 via `@tailwindcss/vite` (pas de config JS).
- D3 : Recharts (pas ECharts) pour limiter le poids ; Phosphor Icons (`@phosphor-icons/react`).
- D4 : pas de génération d'images facturées ; logo/favicon/OG en SVG procédural.
- D5 : `hnrss.org` 502 -> HN Algolia uniquement.
- D6 : mode static = `VITE_STATIC_MODE=true`, données dans `public/data/`.
