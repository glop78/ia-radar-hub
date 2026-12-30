# HANDOFF — AI Radar Hub

## État instantané (fin Tour 5)
- Phase : **P5_QA_SECURITY_DOCS_FINAL terminée — S11_DONE**. Projet livré.
- Gates : `typecheck` + `typecheck:worker` exit 0 · `test` **80/80** · `check:config` **14/14** · `build` OK · `build:static` OK · `wrangler deploy --dry-run` OK (874,21 KiB, 64 assets) · 0 secret · 0 sink XSS.
- Headless : 16/16 (8 routes × 2 thèmes, API live), 0 erreur console, 0 overflow, filtre EEE = 32/788.
- Livrables : `ai-radar-hub-workbuddy.zip` (racine), `MANIFEST.json`, `README.md`, `docs/{ARCHITECTURE,SOURCES_AND_LIMITS,CUSTOMIZATION}.md`, `LICENSE`.

## Ajouts P5
- `public/_headers` (CSP stricte sans unsafe-eval, nosniff, Referrer-Policy, Permissions-Policy, COOP) + `public/robots.txt`.
- `index.html` : OG/Twitter complets + plugin Vite `siteUrlMeta` (`VITE_SITE_URL` -> canonical/og:url/og:image absolus, sinon relatif).
- `packages/core/src/eea.ts` : annotation EEE documentée (Google AI Studio `personal_only_no_end_users`, OVHcloud `ok`, 3 modèles Cloudflare `ok`+`zdr`, reste `unknown`), appliquée pipeline + snapshot.
- `deploy-gh-pages.yml` : mode hybride via `vars.VITE_API_BASE_URL` / `vars.VITE_SITE_URL`.
- Tests : 80 (dont 2 sur la liste blanche EEE et le snapshot).

## Contrats & invariants à préserver
- Chemins relatifs partout (`./data`, `./api`, `./assets`) — sous-dossier GitHub Pages.
- Aucun innerHTML/dangerouslySetInnerHTML sur données externes ; CSP sans unsafe-eval.
- 0 secret dans le dépôt ; max 2 retries/erreur ; sources anti-bot désactivées et documentées.
- EEE : ne jamais annoter sans documentation éditeur ; le filtre ne retient que `ok`.
- Fichiers `src/` < 350 lignes.

## Actions manuelles de mise en production
1. `wrangler login` -> `wrangler d1 create ai-radar-hub-db` -> coller `database_id` dans `cloudflare/wrangler.jsonc`.
2. `wrangler d1 migrations apply ai-radar-hub-db --remote --config cloudflare/wrangler.jsonc`.
3. `wrangler secret put RADAR_INGEST_TOKEN` (+ `GITHUB_DISPATCH_TOKEN`, `CF_ACCOUNT_ID`, `CF_API_TOKEN` optionnels).
4. Renseigner `ALLOWED_ORIGINS` / `GITHUB_REPO` puis `wrangler deploy --config cloudflare/wrangler.jsonc`.
5. GitHub : secrets `RADAR_INGEST_URL`, `RADAR_INGEST_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPENROUTER_API_KEY`, `NTFY_TOPIC` ; variables `ENABLE_SNAPSHOT_AUTO_COMMIT`, `VITE_SITE_URL` (et `VITE_API_BASE_URL` en hybride).
6. Cloudflare Access sur `/api/admin` -> `ACCESS_TEAM_DOMAIN` + `ADMIN_AUD`.
7. (Option) R2 : `wrangler r2 bucket create ai-radar-snapshots`, décommenter `r2_buckets`.
8. (Option) Pages + DuckDNS : A -> 185.199.108.153, custom domain, Enforce HTTPS.
