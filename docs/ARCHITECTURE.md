# Architecture — AI Radar Hub

## 1. Vue d'ensemble

```
                     ┌──────────────────────────────────────────────┐
  Sources publiques  │  scripts/pipeline (Node + tsx, 0 LLM requis) │
  API / RSS / GitHub │  Tier 1/2 → validation Zod → dédup → scores  │
                     └──────────────────┬───────────────────────────┘
                                        │ public/data/*.json (snapshot daté)
              ┌─────────────────────────┼──────────────────────────┐
              ▼                         ▼                          ▼
     ┌─────────────────┐      ┌────────────────────┐     ┌──────────────────┐
     │ GitHub Pages    │      │ Cloudflare Workers │     │ Preview locale   │
     │ statique (PWA)  │◄────►│ Hono + D1 + ASSETS │     │ vite + proxy API │
     │ VITE_STATIC_MODE│ CORS │ /api/* /rss /img   │     │ server/preview-  │
     └─────────────────┘      └─────────┬──────────┘     │ proxy.ts (8788)  │
              ▲                         │                └──────────────────┘
              │        POST /api/ingest │ (Bearer constant-time)
              │                         │
     ┌────────┴─────────────────────────┴──────────────────────────┐
     │ .github/workflows : radar-sync · deploy-cloudflare ·        │
     │ deploy-gh-pages · keepalive                                 │
     └─────────────────────────────────────────────────────────────┘
```

Trois modes de fonctionnement pour **un seul front** :

| Mode | Hébergement | Source des données | Détection |
|---|---|---|---|
| Edge (recommandé) | Worker + Static Assets + D1 | API `/api/*` | sonde `./api/health` → `ok:true` |
| Statique | GitHub Pages / Netlify / sous-dossier | `./data/*.json` | sonde `./api/health` (`ok:false`) |
| Hybride | Pages + Worker distant | API `VITE_API_BASE_URL` | sonde `{base}/api/health` |

## 2. Frontend (`src/`)

- **Entrée** : `src/main.tsx` (thème appliqué avant le premier rendu, enregistrement du service
  worker en production), `src/App.tsx` (routes `React.lazy` + `ErrorBoundary` + `Suspense`).
- **Routeur** : `src/lib/router.ts` — hash router (`#/gratuits?tools=1&no_card=1`), filtres
  sérialisés dans l'URL (`useQueryState`), compatible sous-dossier et rafraîchissement.
- **Couche données** : `src/data/client.ts` sonde `./api/health` (ou `VITE_API_BASE_URL`), pagine
  l'API par 200, valide chaque payload avec les schémas Zod de `packages/core`, puis replie sur
  `./data/*.json` avec avertissements non bloquants. `store.tsx` expose
  `{ status, mode, data, warnings, reload }`.
- **Librairies** : `brief.ts` (briefing, bandes de carte, paliers, `isFreeNoCard`,
  `pickTopByProvider`), `presets.ts` (préréglages 1 clic), `generator.ts`
  (LiteLLM YAML, router JSON, AGENTS.md, memory-bank), `snippets.ts` (6 extraits), `opml.ts`
  (OPML 2.0 échappé), `search.ts` (MiniSearch), `prefs.ts` (localStorage + import/export Zod),
  `labels.ts`, `harnesses.ts`, `format.ts`.
- **Composants** : `Shell` (sidebar, badge de source, thème, raccourcis), `CommandPalette`
  (cmdk + MiniSearch, ⌘K/Ctrl+K), `Drawer`, `ModelDrawer`, `ModelsTable` (TanStack Table v9
  legacy), `ModelCard`, `NewsCard`, `CompareGrid`, `StatusReference`, `CodeBlock`, `Sparkline`,
  `Toast`, `ErrorBoundary`, `ui`.
- **Pages** : `Overview`, `FreeModels`, `News`, `Alerts`, `Compare`, `Generator`, `Tips`,
  `Status` — toutes < 350 lignes.
- **Design system** : `src/styles.css` — tokens OKLCH, thèmes « Obsidian Technical » (dark par
  défaut) et « Paper Engineering » (light), polices auto-hébergées Fontsource (Space Grotesk,
  Inter, JetBrains Mono), `tabular-nums`, `prefers-reduced-motion`.
- **PWA** : `public/sw.js` (version `ai-radar-v2` ; **network-first** pour les navigations et
  `index.html` avec `cache: 'no-store'`, network-first pour `./data/*.json`, cache-first pour les
  assets hachés ; contournement de `/api/*`, `/rss.xml`, `/img/*`), `public/manifest.webmanifest`,
  `public/api/health` (stub `ok:false` évitant un 404 en hébergement statique).

## 3. Contrat de données (`packages/core/`)

Schémas Zod partagés pipeline / Worker / frontend :

- `ModelOffer` : identité, provider, contexte, modalités, pricing, limites, provenance
  (`verification_tier`, `source_url`, `checked_at`, `evidence_excerpt`), `data_policy`,
  `card_requirement`, `eea_status`, `expires_at`, `quality_score`, `status`, `first_seen`,
  `last_changed`.
- `Provider`, `NewsItem`, `Alert`, `ChangeEntry`, `SourceRun`, `Tip`, fichiers racine
  (`ModelsFile`, `ProvidersFile`, `NewsFile`, `AlertsFile`, `ChangelogFile`, `HealthFile`,
  `MetaFile`, `TipsFile`, `TranslationsCache`).
- `security.ts` : `safeFetch`, `assertSafeUrl` (SSRF), `escapeHtml`, `safeLink`,
  `constantTimeEqual`, validation de taille.
- `scoring.ts`, `dedup.ts`, `cluster.ts`, `decode.ts` (entités HTML/XML, texte propre),
  `eea.ts` (annotation EEE documentée — liste blanche).

## 4. Pipeline de collecte (`scripts/pipeline/`)

1. **Collecte parallèle** : OpenRouter `/api/v1/models`, Free-LLM `catalog.json`, ClawLabsAI
   `models.json`, models.dev `api.json`, GitHub Releases `.atom` (19 harnais), flux RSS
   EN/FR/YouTube, HN Algolia.
2. **Enrichissement** : LiteLLM prices (contexte/prix), fusion ClawLabs, déduplication, score
   qualité déterministe (bonus fournisseurs officiels/directs + quota/politique documentés,
   pénalité proxys opaques), annotation EEE (liste blanche) et tag `topup_10` OpenRouter.
3. **Actualités** : parsing RSS/Atom, filtre mots-clés Unicode (frontières de mots, 1 mot fort
   dans le titre ou 2 distincts pour les flux généralistes), exclusion des exports automatisés,
   dédup, clusters, scoring éditorial, traduction FR en cascade (OpenRouter `:free` → Workers AI
   `m2m100` → MyMemory → non traduit) avec cache `translations-cache.json` et contrôle de
   cohérence des compteurs.
4. **Diff & alertes** : comparaison avec le snapshot précédent (`added`, `removed`, `status`,
   promos, expirations) → `changelog.json`, `alerts.json`.
5. **Validation Zod** de chaque fichier avant écriture dans `public/data/`.
6. **Santé** : une ligne par source (`ok`, `http_status`, `ms`, `items`, `error`) →
   `health.json` ; une source en échec n'interrompt jamais le run.

## 5. Backend edge (`cloudflare/`)

- **Hono** (`src/worker.ts`) + `src/db.ts` (requêtes D1, mapping lignes → contrats),
  `src/ingest.ts` (validation Zod, upsert idempotent par `run_id`, chunking 100 paramètres D1),
  `src/auth.ts` (Bearer temps constant + JWT Access RS256/JWKS fail-closed), `src/http.ts`
  (ETag/304, CORS allowlist, en-têtes de sécurité), `src/rss.ts` (RSS 2.0 échappé),
  `src/types.ts` (types structurels Worker).
- **Routes** :

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/health` | `{ok, version, db, generated_at}` (cache 30 s) |
| GET | `/api/state` | dernier snapshot + santé des sources + quotas |
| GET | `/api/overview` | KPI, top picks, radar, santé |
| GET | `/api/providers` | liste filtrable (`q`, `eea`, `free`), paginée |
| GET | `/api/models` | filtres `q`, `free`, `tools`, `vision`, `reasoning`, `no_card`, `zdr`, `eea`, `min_ctx`, `provider`, `status`, tri, pagination |
| GET | `/api/models/:id` | fiche modèle |
| GET | `/api/free-models.json` | format `{object:'list', data:[…]}` (OmniRoute / free-llm-proxy-router) |
| GET | `/api/news` | actus (`lang`, `q`, `tag`, `source`, pagination) |
| GET | `/api/changelog` | diff sur `days` (1–365, `generated_at`) |
| GET | `/api/alerts` | alertes (`severity`, `kind`, pagination, `generated_at`) |
| GET | `/api/tips` | 14 astuces (`generated_at` inclus) |
| GET | `/rss.xml` | flux RSS des actus (`tag`, `lang`, `limit`) |
| GET | `/img/*` | proxy d'images cache R2 (allowlist `IMG_ALLOWED_HOSTS`, sinon 503) |
| POST | `/api/ingest` | ingestion snapshot (Bearer, Zod, `db.batch`) |
| GET | `/api/admin/status` | statistiques admin (JWT Access) |
| POST | `/api/admin/sync` | déclenche `workflow_dispatch` (JWT Access) |

- **D1** (`migrations/0001_init.sql`) : 9 tables (`providers`, `models`, `news`, `changelog`,
  `alerts`, `tips`, `health`, `meta`, `user_state`), 30 index, FTS5 `models_fts` et `news_fts`
  avec triggers de synchronisation, contraintes `CHECK` alignées sur les enums Zod.
- **Cron** `17 */6 * * *` : réveille GitHub Actions (`workflow_dispatch`) pour éviter la pause
  des crons GitHub après 60 jours.
- **Preview locale** (`server/preview-proxy.ts`) : mêmes routes sur `public/data/*.json` +
  `dist/`, ETag/304, CORS, `POST /api/ai/summarize` (503 sans clé), `/api/admin/*` → 401.

## 6. Sécurité

| Couche | Mesure |
|---|---|
| Transport / en-têtes | CSP `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://*.workers.dev; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` — **aucun `unsafe-eval`**, aucun script inline. `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictive, `X-Frame-Options: DENY`. |
| Rendu | JSX uniquement ; aucun `innerHTML`/`dangerouslySetInnerHTML`/`eval` sur données externes ; `escapeHtml` en défense en profondeur ; liens externes `rel="noopener noreferrer"`. |
| Réseau | `safeFetch` : schémas http(s), blocage IP privées/link-local/métadonnées, timeouts, taille max ; `assertSafeUrl` pour le proxy d'images et les redirections. |
| Ingestion | `Authorization: Bearer` comparé en temps constant, `503` si secret absent, `401` sinon ; validation Zod ; `run_id` idempotent. |
| Admin | Cloudflare Access JWT RS256 (JWKS, `aud`, `exp`, `iss`), fail-closed. |
| Secrets | Aucun secret dans le dépôt ; `.env` ignoré ; secrets GitHub/Wrangler uniquement ; `.env.example` vide. |
| Front | Import de préférences validé Zod ; service worker sans mise en cache des réponses API. |
| Chaîne CI | Actions épinglées sur tags officiels vérifiés, permissions minimales (`contents: read`, `write` limité au job `commit-snapshot`), `pnpm install --frozen-lockfile --ignore-scripts`. |

## 7. Builds et configurations

| Commande | Résultat |
|---|---|
| `pnpm run build` | bundle edge/hybride, `dist/` avec `_headers`, `robots.txt`, `api/health`, `data/*.json` |
| `VITE_STATIC_MODE=true pnpm run build` | bundle statique (sonde désactivée), chemins `./assets/…` |
| `VITE_SITE_URL=https://… pnpm run build` | injecte `canonical`, `og:url`, `og:image` absolus |
| `VITE_API_BASE_URL=https://….workers.dev pnpm run build` | mode hybride (sonde l'API distante) |
| `pnpm run worker:bundle` | `.worker-build/worker.js` (esbuild, es2022) |
| `wrangler deploy --dry-run` | vérifie worker + 64 assets, bindings `DB` et `ASSETS` |

Tailles indicatives du build : `index` ≈ 591 kB (gzip 185 kB), `Compare` 466 kB chargé à la
demande (Recharts), `FreeModels` 164 kB, polices WOFF2 locales. Budget projet hors
`node_modules` : ~7 Mo (cible < 30 Mo).

## 8. Invariants à préserver

- Chemins relatifs (`./data`, `./api`, `./assets`) pour le sous-dossier GitHub Pages.
- `public/api/health` présent dans `dist/` (évite un 404 de sonde en statique).
- Aucune donnée externe injectée en HTML brut.
- Le pipeline ne fait jamais échouer l'ensemble pour une source ; 2 tentatives max par erreur.
- Toute évolution de schéma se fait dans `packages/core/src/schema.ts` **et**
  `cloudflare/migrations/`.
