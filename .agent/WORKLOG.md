# WORKLOG — AI Radar Hub

## Tour 1 — P1_INIT_RESEARCH_DESIGN (2026-12-30)

### Commandes exécutées (preuves)
- `ls -la /workspace` -> vide hors `.codebuddy/`.
- Versions : node v22.22.3, pnpm 12.16.1, npm 12.2.1, git 2.43.0, python 3.11.1. 5 CPU, 8 Go RAM, 119 Go libres.
- Sonde réseau `curl -sL --max-time 12` sur 21 URLs -> 20 x HTTP 200, 1 x HTTP 502 (`hnrss.org`).
- Inspection schémas JSON via python3 urllib :
  - Free-LLM catalog : 103 providers, 580 modèles, champs `free_tier/category/signup_requirement/rate_limit/daily_limit/openai_compatible/needs/models[]`.
  - OpenRouter : 491 modèles, 14 `:free`, champs `pricing/context_length/architecture/supported_parameters/reasoning`.
  - ClawLabsAI : `updated_at 2026-12-30T11:37:52Z`, 18 modèles, champs `score/quality/rate_limit/supports_tools`.
  - models.dev : 330 providers.

### Décisions
- D5 : `hnrss.org` HS (502) -> HN Algolia seul.
- D3 : Recharts retenu (poids réduit) vs ECharts.
- D1/D2/D4/D6 : voir `.agent/PLAN.md` §10.

### Approches rejetées
- Scraping Reddit/X : blacklist + IP cloud 403 -> rejeté.
- `api.github.com/.../releases` : rate limit 60/h non authentifié -> préféré `.atom` (pas de quota API).
- Télécharger `epoch.ai/data/all_ai_models.csv` (7 Mo) en intégralité dans le snapshot front -> rejeté, échantillonnage/agrégat uniquement.

### Blocages
- Aucun bloquant. 1 source dégradée (hnrss 502), contournée.

### Retries
- Aucun (0/2).


## Tour 2 — P2_SCAFFOLD_AND_DATA_PIPELINE (2026-12-30)

### Livré
- Projet TS strict : package.json (pnpm), tsconfig.json (TS 7.1.2, `paths` sans `baseUrl`), vite.config.ts (base './', alias @core/@, @tailwindcss/vite), vitest.config.ts.
- `packages/core/src/` : schema.ts (Zod 4, champs titleOriginal/summaryOriginal/lang/translationStatus + provenance), decode.ts (entités HTML décimales/hex/nommées, double encodage, stripHtml, cleanUrl utm_*/amp;utm_*, hash FNV-1a, normalizeTitle), security.ts (anti-SSRF IPv4/IPv6/mapped, safeFetch timeout+cap+redirect contrôlé, constantTimeEqual, escapeHtml, safeLink), scoring.ts, dedup.ts, cluster.ts.
- `scripts/pipeline/` : context.ts (santé par source), env.ts (.env sans dépendance), feed-parse.ts (RSS 2.0 / RDF / Atom / YouTube via fast-xml-parser, processEntities:false), feeds.ts (11 EN + 5 FR + YouTube + 13 dépôts GitHub + mots-clés FR/EN), sources/{openrouter,clawlabs,freellm,modelsdev,litellm,github,rss,hn}.ts, translate.ts (cache + 3 fournisseurs + chunking 450 octets UTF-8), tips.ts (14 fiches FR), build-snapshot.ts (merge/diff/alertes/clusters/free-models), index.ts.
- `public/data/` : models.json (788 modèles, 1,09 Mo), providers.json (127), news.json (219), alerts.json (33), health.json, tips.json (14), changelog.json, translations-cache.json (39 entrées), meta.json, free-models.json (362 Ko).
- Front minimal P2 : index.html, src/{main.tsx,App.tsx,styles.css} (tokens OKLCH dark/light), public/{favicon.svg,og.svg,manifest.webmanifest}.
- Tests : 36 tests Vitest (decode/entités, utm, SSRF IPv4/IPv6, XSS, scoring, dédup, clustering, parseFeed RSS/Atom, chunking 450 octets, cache, diff, free-models API).

### Preuves (sorties exactes)
- `pnpm run pipeline` -> `OK en 35.4s — 788 modeles, 127 providers, 219 actus, 33 alertes, 0 changements, sources 35/37 (1918 Ko)` ; échecs : MIT News (challenge HTML), Siècle Digital (403).
- `pnpm run typecheck` -> exit 0 (`tsc --noEmit`, 0 erreur).
- `pnpm run test` -> `Test Files 2 passed (2) / Tests 36 passed (36)`.
- `pnpm run build` -> `✓ built in 206ms` (dist/assets/index-*.js 313,81 kB).
- `VITE_STATIC_MODE=true pnpm run build` -> `✓ built in 232ms` ; dist/index.html référence `./assets/...`, `./favicon.svg`, `./manifest.webmanifest`.
- Scan secrets (sk-/ghp_/AKIA/AIza) -> 0 hit. Un seul lockfile : `pnpm-lock.yaml`.
- Taille hors node_modules : 4,6 Mo (dont public/data 1,9 Mo, dist 2,3 Mo).

### Corrections appliquées (1 retry par erreur, max 2)
1. tsconfig : `baseUrl` supprimé (TS 7.1.2 l'interdit) -> paths relatifs `./packages/...`.
2. buildMeta : `cache_size` (snake_case du schéma) au lieu de `cacheSize`.
3. parseIpv6 : boucle de groupes corrigée (16 octets) + queue IPv4 mappée (`::ffff:127.0.0.1`).
4. stripHtml : balises en ligne retirées sans espace (mots non coupés).
5. normalizeModelKey : dernier segment de chemin (appariement LiteLLM).
6. Flux bloqués : 0 élément RSS -> erreur explicite (santé honnête au lieu de « ok 0 item »).
7. Test traduction rendu hors-ligne (`{ offline: true }`) pour éviter un appel réseau réel en test.

### Approches rejetées
- `api.github.com/releases` (quota 60/h) -> `.atom` conservé.
- Traduction par défaut sans clé : MyMemory quota partagé épuisé (HTTP 429) -> toléré, fallback `untranslated` ; le cache persistant évite de redemander.
- models.dev intégral (10 890 modèles) -> plafonné à 200 modèles à coût nul, providers `md-*`.

### Blocages
- Siècle Digital 403, MIT News challenge anti-bot, hnrss 502, MyMemory 429 intermittent. Aucun n'empêche le pipeline (sources 35/37).


## Tour 3 — P3_EDGE_BACKEND_AND_AUTOMATION (2026-12-30)

### Mini-correctif P2
- Écart de compteur news expliqué : l'ancien 35+25+164 venait d'un run antérieur. Valeurs réelles 2026-12-30 : 219 = 35 `native_fr` + 25 `auto_fr` + 159 `untranslated` (meta.translations identique).
- Ajout d'une assertion bloquante dans `scripts/pipeline/index.ts` (recalcul depuis les éléments finaux ; échec explicite si incohérence).
- `feeds.ts` : `disabled` + note honnête pour `siecle_digital` (403 anti-bot) et `mit_csail` (challenge HTML en 200). `collectFeeds` les journalise en échec explicite dans health.json (37 sources : 35 OK, 2 désactivées).

### Livré
- `cloudflare/wrangler.jsonc` : Workers Static Assets (`../dist`, binding ASSETS, SPA fallback), D1 `ai-radar-hub-db`, cron `17 */6 * * *`, vars non sensibles ; R2 commenté + Workers AI commenté (0 € sans CB).
- `cloudflare/migrations/0001_init.sql` : 9 tables (providers, models, news, changelog, alerts, tips, health, meta, user_state) + colonne `run_id` pour le remplacement idempotent, 20 index, CHECK alignés sur Zod, FTS5 `models_fts(name, provider, tags_json)` et `news_fts(title, excerpt, summary_fr, source)` + 6 triggers de synchro.
- `cloudflare/src/` : worker.ts (Hono : /api/health, /api/overview, /api/providers, /api/models(+pagination), /api/models/:id, /api/free-models.json, /api/news, /api/changelog, /api/alerts, /api/tips, /api/state, /rss.xml, /img/*, /api/ingest, /api/admin/*, cron), db.ts, ingest.ts (chunking D1 100 params, ON CONFLICT, replace par run_id, validation Zod), auth.ts (Bearer constant-time 401/503 + JWT Access RS256/JWKS fail-closed), http.ts (ETag/304, CORS, en-têtes sécurité), rss.ts (échappement XML), types.ts (types structurels sans conflit DOM).
- `server/preview-proxy.ts` : mêmes routes sur `public/data/*.json`, ETag/304, CORS, statique `dist/`, POST /api/ingest (503/401/200), POST /api/ai/summarize (503 sans clé).
- `.github/workflows/` : radar-sync.yml (collecte + tests + push /api/ingest par dataset chunké + notify + job commit-snapshot isolé), deploy-cloudflare.yml, deploy-gh-pages.yml (VITE_STATIC_MODE, cron 55 */6), keepalive.yml. Tags officiels vérifiés en live (`git ls-remote`) : checkout@v7, setup-node@v7, cache@v6, configure-pages@v6, upload-pages-artifact@v5, deploy-pages@v5, pnpm/action-setup@v6, upload-artifact@v7, download-artifact@v8.
- `scripts/ci/{push-ingest,notify-alerts}.mjs`, `scripts/checks/check-config.py`, `local-collector/{collect.mjs,README.md}`, `.env.example` harmonisé, `.gitignore`.
- `tests/helpers/d1-sqlite.ts` (adaptateur D1 sur node:sqlite) + `tests/sql.test.ts` (18 tests).

### Preuves (sorties exactes)
- `pnpm run test` -> `Test Files 3 passed (3) / Tests 54 passed (54)` (dont 18 tests SQL réel).
- SQL réel : migration + ingestion des vrais fichiers -> 788 modèles, 127 providers, 219 actus, 33 alertes, 14 tips ; FTS5 `gemma` > 0, `deepseek` > 0, `integrity-check` OK.
- `pnpm run typecheck` exit 0 ; `pnpm run typecheck:worker` exit 0.
- `pnpm run worker:bundle` -> 859 257 octets ; `wrangler deploy --dry-run` -> 874,21 KiB (gzip 146,12 KiB), bindings DB + ASSETS.
- `pnpm run check:config` -> `14 contrôles OK, 0 erreur` (YAML PyYAML, tags, permissions, secrets).
- Smoke test preview-proxy : health 200, models 200 (total 463 pour tools=1), tips 200 (14), free-models 200 (`object=list`), news fr 200 (total 35), rss 200 (3 items), ETag -> 304, ingest 401/401/200, sans jeton configuré 503, ai/summarize 503, static / 200, CORS `*` sur GET public.
- `pnpm run build` ✓ 407 ms ; `VITE_STATIC_MODE=true pnpm run build` ✓ 201 ms ; scan secrets 0 hit ; taille 5,7 Mo hors node_modules.

### Corrections (1 retry par erreur, max 2)
1. `*/` dans un commentaire JSDoc de worker.ts -> commentaire `//`.
2. Conflits de types DOM vs @cloudflare/workers-types -> types structurels locaux dans `cloudflare/src/types.ts`.
3. WebCrypto `BufferSource` (TS 7) -> cast `as unknown as never`.
4. FTS5 : colonne `tags` inexistante dans la table de contenu -> renommée `tags_json` (exigence FTS5 content=).
5. `secrets` interdit dans `if:` GitHub Actions -> secrets passés en `env` de job puis testés via `env.X != ''`.
6. YAML keepalive : scalaire contenant `: ` -> reformulé.
7. esbuild CLI absent -> ajouté en devDependency ; cache wrangler `.worker-build` supprimé + .gitignore.
8. Test FTS news sur `openrouter` (0 occurrence réelle) -> `deepseek` / `llm`.

### Approches rejetées
- `node --experimental-strip-types` pour le preview -> imports sans extension non résolus ; `tsx` retenu.
- R2 par défaut : carte bancaire requise -> binding laissé commenté, garde 503 explicite.
- `account_id` vide dans wrangler.jsonc -> supprimé (warning wrangler).


## Tour 4 — P4_FRONTEND_COMPLETE_APP (2026-12-30)

### Livré
- Design system OKLCH dual-mode (`src/styles.css`) : « Obsidian Technical » dark défaut + « Paper Engineering » light, polices auto-hébergées Fontsource (Space Grotesk, Inter, JetBrains Mono), tokens composants (.card, .btn, .chip, .input, .code-wrap, .prose-read), tabular-nums, prefers-reduced-motion.
- Coque & UX : `Shell.tsx` (sidebar desktop, drawer mobile, badge source API live / Snapshot vérifié / Hors-ligne, thème, aide raccourcis), `CommandPalette.tsx` (cmdk + MiniSearch : navigation, modèles, actus, astuces, actions), raccourcis ⌘K/Ctrl+K, /, j/k, m, f, t, ?, Échap.
- Couche données `src/data/` : `client.ts` (sonde API relative ./api/health puis /api/* paginé 200/page, repli ./data/*.json, validation Zod avec avertissements non bloquants), `store.tsx` (contexte + reload + online), `types.ts`.
- Librairies `src/lib/` : router hash + filtres URL (useQueryState), prefs localStorage + Zod import/export, opml (OPML 2.0 échappé), brief (briefing éditorial, bandes de carte, paliers de contexte), generator (LiteLLM YAML, router JSON, AGENTS.md, memory-bank), snippets (6 extraits : cURL, TS, Python, OpenCode, Pi, LiteLLM), search (MiniSearch), format, labels, harnesses (19 harnais).
- Composants : ui, Toast, ErrorBoundary, Drawer, CodeBlock, Sparkline, ModelDrawer, ModelsTable (TanStack Table v9 via useLegacyTable), ModelCard, NewsCard, PickColumn, CompareGrid, StatusReference.
- Modules : M1 Overview (briefing 5 actus éditoriales FR, KPI + sparklines réelles, top choix par usage, radar, santé), M2 FreeModels (cartes par bandes Permanent sans CB / Dépôt unique / Promo-Essai / Modalités non documentées / Retiré, tableau triable paginé, filtres URL, drawer 6 snippets + pièges + provenance, comparateur 4), M3 News (regroupement doublons +N, filtre langue, bascule original/FR carte + drawer, période/source/scope/tri, synthèse IA 503 propre, OPML 2.0, RSS mode API), M4 Alerts (timeline filtrable, comptes à rebours, diff quotidien, configurateur ntfy/Telegram/Discord/Webhook copie seule), M5 Compare (Recharts nuage qualité×contexte, top providers, conditions de carte, matrice 19 harnais), M6 Generator, M7 Tips + Status (santé 37 sources, sources exclues, budget Cloudflare 0 €, rappel EEE, export/import prefs Zod, panneau admin 401 fail-closed).
- PWA : `public/sw.js` (cache shell + snapshots, bypass /api/*, /rss.xml, /img/*, chemins relatifs), `public/api/health` (sonde statique ok:false pour éviter un 404 en hébergement statique), découpage par module via React.lazy.
- Backend : `server/preview-proxy.ts` ajoute /api/admin/* -> 401 fail-closed (cohérent Worker).
- Tests : `tests/frontend.test.ts` (24 tests) + `vitest.config.ts` alias @/@core.

### Preuves (sorties exactes)
- `pnpm run typecheck` exit 0 ; `pnpm run typecheck:worker` exit 0.
- `pnpm run test` -> `Test Files 4 passed (4) / Tests 78 passed (78)`.
- `pnpm run build` -> `✓ built in 556ms` (index 591,51 kB gzip 184,77 ; Compare 465,58 kB chargé à la demande ; FreeModels 164 kB).
- `VITE_STATIC_MODE=true pnpm run build` -> `✓ built in 622ms` ; dist/index.html en `./assets/…`.
- Headless Chromium (Playwright) : 8 routes × 2 viewports (1440×900, 390×844) × 2 thèmes = 32 combinaisons, 0 problème (0 erreur console, 0 débordement horizontal, 0 balise HTML brute). Interactions : 38/38 OK (palette, drawers, 6 snippets, filtres URL, vue tableau, OPML, téléchargements, graphiques Recharts, 14 astuces, wrapping code mobile 330/330, santé 37 sources, admin désactivé en statique, export prefs, 0 erreur console).
- Mode API live via preview-proxy : 16 combinaisons (8 routes × 2 viewports) 0 problème, badge « API live », KPI 788, 168 cartes, 0 erreur console ; synthèse IA -> 503 message propre ; admin -> 401 verrouillé.
- Sous-dossier (`/dist/`) : h1, badge « Snapshot vérifié », 788, 168 cartes, 0 erreur console.
- `pnpm run check:config` -> `14 contrôles OK, 0 erreur` ; scan secrets 0 hit ; taille 6,8 Mo (dist 3,9 Mo, public/data 2,0 Mo, src 356 Ko).

### Corrections (1 retry par erreur, max 2)
1. TanStack Table v9 : imports `useLegacyTable`/`LegacyColumnDef` depuis `@tanstack/react-table/legacy` + `flexRender` depuis la racine.
2. Débordement mobile #/gratuits (556 px) : `min-w-0` + `w-full` sur carte/bouton + grille `grid-cols-1`.
3. 404 console sur sonde /api/health en statique : sonde relative `./api/health` + fichier `public/api/health` (`ok:false`).
4. Signature `navigate` harmonisée `Record<string, string | undefined>`.
5. Découpage des 5 fichiers > 350 lignes (NewsCard, ModelCard, PickColumn, CompareGrid, StatusReference) ; tous < 350 lignes.

### Approches rejetées
- Sonde API en chemin absolu `/api/health` -> 404 en sous-dossier GitHub Pages.
- 5 fichiers monolithiques > 350 lignes -> découpés en composants.

## Tour 5 — P5_QA_SECURITY_DOCS_FINAL (2026-12-30) — S11_DONE

### Livré
- `public/_headers` : CSP stricte sans `unsafe-eval` (`script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `connect-src 'self' https://*.workers.dev`), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`, `COOP`, cache `assets` immutable / `sw.js` no-cache / `data/*.json` 300 s. + `public/robots.txt`.
- `index.html` : métadonnées OG/Twitter complètes, `robots`, chemins relatifs ; plugin Vite `siteUrlMeta` qui injecte `canonical`, `og:url` et `og:image` absolus quand `VITE_SITE_URL` est défini (sinon chemins relatifs compatibles sous-dossier). `.env.example` documente `VITE_API_BASE_URL`, `VITE_SITE_URL`.
- EEE/RGPD : nouveau `packages/core/src/eea.ts` (liste blanche `DOCUMENTED_PROVIDER_EEA` + `DOCUMENTED_MODEL_EEA`, `applyDocumentedEea` idempotent), branché dans `scripts/pipeline/index.ts` et appliqué au snapshot : Google AI Studio `personal_only_no_end_users` (9 modèles), OVHcloud `ok` (29 modèles), 3 modèles Cloudflare `ok` + `zdr` (top 3 qualité : qwen3.8-27b, glm-4.7-flash, gpt-oss-20b), 747 modèles et 125 fournisseurs `unknown`. Textes UI `#/gratuits` et `#/statut` mis à jour. Filtre EEE-RGPD = 32 / 788 modèles.
- Workflow `deploy-gh-pages.yml` : mode hybride sans code (`vars.VITE_API_BASE_URL` -> `VITE_STATIC_MODE=false` + URL injectée ; `vars.VITE_SITE_URL`).
- Docs FR : `README.md` (modes 1/2/3 + hybride, Access, ntfy, DuckDNS 185.199.108.153, local-collector), `docs/ARCHITECTURE.md`, `docs/SOURCES_AND_LIMITS.md`, `docs/CUSTOMIZATION.md`, `LICENSE` (MIT), `MANIFEST.json`.
- Tests : +2 tests EEE dans `tests/core.test.ts` (80 tests).

### Preuves (sorties exactes)
- `pnpm run typecheck` exit 0 ; `pnpm run typecheck:worker` exit 0.
- `pnpm run test` -> `Test Files 4 passed (4) / Tests 80 passed (80)`.
- `pnpm run check:config` -> `14 contrôles OK, 0 erreur` (Variables workflows (4) documentées).
- `pnpm run build` -> ✓ built (index 591.51 kB gzip 184.76, Compare 465.58 kB) ; `VITE_SITE_URL=... pnpm run build` -> canonical/og:url/og:image absolus vérifiés ; `VITE_STATIC_MODE=true pnpm run build` -> ✓ built 599 ms, `./assets/...`.
- `wrangler deploy --dry-run` -> `Read 64 files from dist`, `Total Upload: 874.21 KiB / gzip: 146.12 KiB`, bindings `DB` + `ASSETS`.
- Scan secrets (sk-/ghp_/AKIA/AIza/clés privées) : 0 hit. Scan `innerHTML|dangerouslySetInnerHTML|eval(|new Function` : 0 sink sur données externes (2 occurrences = consigne/commentaire).
- Headless Chromium (preview API) : 8 routes × 2 thèmes = 16/16, 0 erreur console, 0 débordement ; `#/gratuits?eea=1` -> `32 / 788 modèles · 1 filtre(s)` ; `#/statut` affiche la règle EEE.
- `/api/models?eea=ok` (preview-proxy) -> `total 32`.
- Archive `ai-radar-hub-workbuddy.zip` : générée via Python `zipfile` (dotfiles inclus), test `python3 -m zipfile -t` OK, exclusions node_modules/dist/.git/.wrangler/.worker-build/caches/zip.

### Corrections
- Comptage index D1 dans ARCHITECTURE.md (30 index réels, pas 20).
- Aucun autre retry.

### Approches rejetées
- Ajouter `personal_only_no_end_users` au filtre EEE-RGPD : non, le filtre reste strictement `ok` (compatible utilisateurs finaux).
- Injecter `_headers` dans le Worker uniquement : conservé en fichier statique (Cloudflare Pages/Workers assets/Netlify) + `SECURITY_HEADERS` Worker déjà en place.

## Tour 6 — P6_PROD_POLISH (2026-12-30) — S12_PROD_POLISH_DONE

### Corrections livrées
1. **generated_at (critique)** : `getGeneratedAt(env)` dans `cloudflare/src/db.ts` (meta.generated_at sinon ISO) ; `GET /api/tips`, `/api/alerts`, `/api/changelog` renvoient désormais `generated_at` (Worker + `server/preview-proxy.ts` par parité). Test SQL réel : les 3 réponses passent `TipsFileSchema` / `AlertsFileSchema` / `ChangelogFileSchema`.
2. **Filtre mots-clés** : `scripts/pipeline/feeds.ts` réécrit avec frontières de mots Unicode (`(?<![\p{L}\p{N}])…(?!…)`) après normalisation ; `ia`/`ai` ne matchent plus « familial », « faille », « généalogique » ; `passesGeneralistFilter` exige 1 mot fort dans le titre OU 2 mots-clés distincts pour Numerama/Korben/Next.ink ; `isAutomatedNoise` exclut « Exportation du catalogue OmniRoute Radar » / « catalog export » (RSS + GitHub) ; Import AI désactivé (HTTP 403 Substack sur CI Azure).
3. **Scoring & diversité** : `TRUSTED_PROVIDER_SLUGS` (OpenRouter, NVIDIA NIM, Google AI Studio, Cloudflare Workers AI, OVHcloud, Cerebras, Groq, Scaleway) +8, quota documenté +3, politique documentée +4, proxy opaque -5 ; `pickTopByProvider` (1 modèle/fournisseur par colonne M1) ; `defaultGeneratorOptions` (1 fournisseur par niveau de cascade) ; ordre de cascade préservé dans litellm/router/agents/memory ; définition unique `isFreeNoCard` → **540** partout (537 actives + 3 dégradées) ; tag `topup_10` sur les offres OpenRouter avec « $10 topup » (palier optionnel, base sans CB conservée).
4. **Lisibilité/UX** : Compare YAxis `interval={0}` + `width={160}` + hauteur 230 px (10 labels visibles) ; sidebar `min-h-0` + footer compact `shrink-0` (Réf. 2026-12-30 sur une ligne) ; `#/gratuits` préréglages 1 clic (`src/lib/presets.ts` + `ModelPresets.tsx` : Recommandés fiables 95, Directs sans proxy 105, ZDR 9, 1M 259), cartes max 3 colonnes, typo/contraste secondaires relevés ; `#/actus` 2 colonnes `gap-4`, titres 15.5 px, puce « Hors bruit / Éditorial » (exclut releases + Hacker News) ; `#/generateur` bandeau glossaire (ZDR, RPM/RPD, fallback Ollama, sans CB), selects élargis + tooltips.
5. **Service worker** : `ai-radar-v2`, network-first `cache: 'no-store'` pour navigations ET `index.html` (évite les chunks hachés obsolètes après redéploiement), data JSON network-first, assets hachés cache-first.

### Preuves (sorties exactes)
- `pnpm run pipeline` -> `788 modèles, 127 providers, 198 actus, 41 alertes, 8 changements, sources 34/37` (3 désactivées : MIT CSAIL, Siècle Digital, Import AI). 0 « House of the Dragon », 0 « ASUS Touchpad », 0 « OmniRoute Radar », 0 « Import AI » dans news + briefing.
- `pnpm run typecheck` exit 0 ; `pnpm run typecheck:worker` exit 0.
- `pnpm run test` -> `Test Files 4 passed (4) / Tests 89 passed (89)`.
- `pnpm run check:config` -> `14 contrôles OK, 0 erreur`.
- `pnpm run build` -> ✓ 654 ms (index 591,71 kB gzip 184,80) ; `VITE_STATIC_MODE=true` ✓ 653 ms ; rebuild edge ✓ 580 ms.
- `wrangler deploy --dry-run` -> `Read 64 files`, `Total Upload: 874.71 KiB / gzip: 146.24 KiB`, bindings DB + ASSETS.
- Headless Chromium (preview API) : 8 routes × 2 thèmes, 0 erreur console, 0 overflow ; `#/gratuits` préréglages 95/105/9/259, 3 colonnes ; `#/` 540 sans CB, 3 fournisseurs distincts par colonne ; `#/comparateur` 10 labels Y ; `#/actus` 198 actus, éditorial 130, 2 colonnes ; `#/generateur` bandeau présent, selects 357/238/238/238 px ; `#/statut` aucune alerte jaune, 34/37.
- Preview proxy : `/api/tips`, `/api/alerts`, `/api/changelog?days=365` renvoient `generated_at=2026-12-30T19:59:05.338Z`.

### Corrections
- `buildLiteLlmConfig`/`buildRouterJson`/`buildAgentsMd`/`buildMemoryBank` utilisaient l'ordre du tableau `models` au lieu de l'ordre de la cascade → helper `selectOrdered`.
- `preset` manquant dans les dépendances du `useMemo` de `#/gratuits` → ajouté.
- Compteurs de tests front/snapshot mis à jour (198 actus, 41 alertes, 34 sources OK).
