# CODEBUDDY.md — AI Radar Hub

Règles Always compactes. Source de vérité détaillée : `.agent/PLAN.md`.

## Projet
Tableau de bord dynamique des gratuités, quotas, promos et actualités IA.
100 % gratuit (0 €), sans carte bancaire. Données réelles vérifiées, jamais inventées.
Locale : fr-FR, conformité RGPD/EEE.

## Architecture 3 modes (même codebase front)
1. `edge` (défaut) : Cloudflare Workers Static Assets + Hono + D1 (SQLite FTS5) + R2.
   Frontend appelle `/api/*`. Snapshot JSON servi en fallback.
2. `static` (`VITE_STATIC_MODE=true`) : GitHub Pages / preview WorkBuddy.
   Fetch `public/data/*.json` + MiniSearch client + localStorage.
3. `dev` : Vite + `server/preview-proxy.ts` (proxy local sans CORS).

Le client détecte le mode au runtime : sonde `/api/health` (timeout 1,5 s) -> bascule auto.

## Commandes canoniques
```bash
pnpm install                 # deps
pnpm run typecheck           # tsc --noEmit (strict)
pnpm run test                # vitest run
pnpm run build               # vite build -> dist/ (mode edge)
VITE_STATIC_MODE=true pnpm run build   # dist/ statique
pnpm run pipeline            # collecte -> public/data/*.json
pnpm run dev                 # vite + preview-proxy
```
Gate avant tout commit : `typecheck` + `test` + `build` (les deux modes) = exit 0.

## Invariants sécurité (non négociables)
- ZÉRO secret dans le dépôt. Variables d'env uniquement + `.env.example`.
- Jamais `innerHTML` / `dangerouslySetInnerHTML` sur du contenu externe (RSS, web, LLM).
- URLs rendues : http/https uniquement, `rel="noopener noreferrer nofollow"`.
- Pipeline : anti-SSRF (bloquer localhost, 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1, fc00::/7 ; schémas http/https seuls ; timeout 8–12 s ; plafond taille réponse 8 Mo).
- `POST /api/ingest` : `Authorization: Bearer <INGEST_TOKEN>` comparé en temps constant (hash SHA-256 + timingSafeEqual).
- `/api/admin/*` : JWT Cloudflare Access vérifié (JWKS, signature, aud, exp) — fail-closed.
- Validation Zod stricte sur toute entrée externe et sortie LLM.
- LLM de synthèse : zéro outil, texte source = donnée non fiable (anti-prompt-injection).

## Budget Cloudflare Free
- D1 : utiliser `db.batch()` (1 aller-retour au lieu de N). Index sur tous les filtres/tris.
- Réponses API : `Cache-Control` + `ETag`. Workers AI : `< 10K Neurons/jour`, `maxEnrichPerRun` plafonné.
- Cron Trigger (bypass limite 60 j GitHub Actions) -> `workflow_dispatch`.

## Anti-boucle (disjoncteurs)
1. Planifier une fois -> exécuter en parallèle -> vérifier par commande réelle -> avancer.
2. Max 2 tentatives de correction sur une même erreur. 3e échec -> noter cause dans `.agent/WORKLOG.md` + contournement documenté.
3. Ne jamais réécrire un fichier qui compile et passe ses tests.
4. Ne pas remettre en cause une décision figée dans `.agent/PLAN.md` sans preuve d'échec exécutable.
5. Fichiers < 400 lignes, complets (jamais d'ellipses).

## Protocole .agent/
À chaque fin de tour : mettre à jour `state.json`, `WORKLOG.md` (preuves + approches rejetées), `HANDOFF.md` (< 55 lignes), `SOURCES_VERIFIED.json`.
Reprise : lire `HANDOFF.md` puis `state.json` puis `PLAN.md`.

## Sources mortes (ne pas coder)
Reddit direct, X/Twitter direct, Nitter, transcriptions YouTube depuis IP cloud, Brave Search API.
Détails et liste complète : `.agent/PLAN.md` §Sources.
