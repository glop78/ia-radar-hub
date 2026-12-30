# HANDOFF — AI Radar Hub

## État instantané (fin Tour 6)
- Phase : **P6_PROD_POLISH terminée — S12_PROD_POLISH_DONE**. Projet livré et polis.
- Gates : `typecheck` + `typecheck:worker` exit 0 · `test` **89/89** · `check:config` **14/14** · `pipeline` OK (788 modèles, 127 providers, 198 actus, 41 alertes, 34/37 sources) · `build` + `build:static` OK · `wrangler deploy --dry-run` OK (874,71 KiB, 64 assets).
- Livrables : `ai-radar-hub-workbuddy.zip` (racine), `MANIFEST.json`, `README.md`, `docs/*`, `LICENSE`.

## Correctifs P6
- `generated_at` ajouté à `/api/tips`, `/api/alerts`, `/api/changelog` (Worker + preview-proxy) + test Zod.
- Filtre mots-clés Unicode strict (frontières), 1 mot fort OU 2 distincts, exclusion exports OmniRoute, Import AI désactivé.
- Scoring : bonus directs/officiels documentés, pénalité proxys opaques ; 1 modèle/fournisseur (M1 + cascade M6) ; 540 sans CB partout ; tag `topup_10` OpenRouter (palier optionnel).
- UX : Compare 10 labels (160 px, interval 0) ; sidebar footer compact ; `#/gratuits` préréglages 1 clic + 3 colonnes ; `#/actus` 2 colonnes + « Hors bruit / Éditorial » ; `#/generateur` glossaire + selects élargis.
- SW `ai-radar-v2` : network-first pour navigations et `index.html`.

## Contrats & invariants à préserver
- Chemins relatifs partout (`./data`, `./api`, `./assets`) — sous-dossier GitHub Pages.
- Aucun innerHTML/dangerouslySetInnerHTML sur données externes ; CSP sans unsafe-eval.
- 0 secret dans le dépôt ; max 2 retries/erreur ; sources anti-bot désactivées et documentées.
- EEE : ne jamais annoter sans documentation éditeur ; le filtre ne retient que `ok`.
- `generated_at` obligatoire dans toute réponse validée par les schémas `*FileSchema`.
- Fichiers `src/` < 350 lignes.

## Actions manuelles de mise en production
1. `wrangler login` -> `wrangler d1 create ai-radar-hub-db` -> coller `database_id` dans `cloudflare/wrangler.jsonc`.
2. `wrangler d1 migrations apply ai-radar-hub-db --remote --config cloudflare/wrangler.jsonc`.
3. `wrangler secret put RADAR_INGEST_TOKEN` (+ `GITHUB_DISPATCH_TOKEN`, `CF_ACCOUNT_ID`, `CF_API_TOKEN` optionnels).
4. Renseigner `ALLOWED_ORIGINS` / `GITHUB_REPO` puis `wrangler deploy --config cloudflare/wrangler.jsonc`.
5. GitHub : secrets `RADAR_INGEST_URL`, `RADAR_INGEST_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPENROUTER_API_KEY`, `NTFY_TOPIC` ; variables `ENABLE_SNAPSHOT_AUTO_COMMIT`, `VITE_SITE_URL` (et `VITE_API_BASE_URL` en hybride).
6. Cloudflare Access sur `/api/admin` -> `ACCESS_TEAM_DOMAIN` + `ADMIN_AUD`.
7. (Option) R2 ou GitHub Pages + DuckDNS (A -> 185.199.108.153).
