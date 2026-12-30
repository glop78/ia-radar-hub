# AI Radar Hub

Tableau de bord **0 €** des modèles IA gratuits, quotas, promos et actualités vérifiées.
Frontend React 19 + Vite 8 (Tailwind v4, TanStack Table, Recharts, cmdk, MiniSearch, PWA) et
backend optionnel Cloudflare Workers + D1 + Hono. **Aucune carte bancaire requise** dans le
mode recommandé ; R2 reste strictement optionnel.

> Données de référence du snapshot livré : **30 décembre 2026** — 788 modèles, 127 fournisseurs,
> 198 actualités, 41 alertes, 14 astuces, 37 sources suivies (34 OK, 3 désactivées).

## Les 8 vues

| Route | Rôle |
|---|---|
| `#/` | Briefing de 5 actus éditoriales FR, KPI + sparklines réelles, top choix par usage, radar express, santé du stack |
| `#/gratuits` | 168 cartes par bandes (Permanent sans CB / Dépôt unique / Promo-Essai / Non documenté / Retiré), tableau triable paginé, filtres multi-facettes dans l'URL, drawer détail (RPM/RPD/TPM/TPD, pièges, provenance, 6 snippets cURL/TS/Python/OpenCode/Pi/LiteLLM), comparateur 4 modèles |
| `#/actus` | Regroupement des doublons, filtre de langue (FR natif / traduits / EN), bascule original ↔ FR, période/source/scope/tri, synthèse IA (503 propre sans clé), export OPML 2.0, flux RSS en mode API |
| `#/alertes` | Timeline filtrable, comptes à rebours, diff quotidien, configurateur de notifications (ntfy.sh / Telegram / Discord / Webhook, copie seule) |
| `#/comparateur` | Nuage Qualité × Contexte (échelle log), top 10 fournisseurs, répartition des conditions de carte, matrice de 19 harnais, comparaison côte à côte |
| `#/generateur` | Cascade de modèles gratuits actifs sans CB → `litellm_config.yaml` (garde-fous DeepSeek 1214), `router.json`, `AGENTS.md`, `memory-bank/` |
| `#/astuces` | 14 fiches filtrables, copie, favoris |
| `#/statut` | Santé des 37 sources, sources exclues fin 2026, budget Cloudflare 0 €, règle EEE, export/import JSON des préférences (Zod), panneau admin 401 fail-closed |

Préréglages 1 clic sur `#/gratuits` : Recommandés fiables · Directs sans proxy · ZDR / Privé · 1M contexte.

Toutes les routes fonctionnent aussi en sous-dossier (`https://compte.github.io/ai-radar-hub/`) :
chemins relatifs, hash router, `base: './'`.

## Prérequis

- **Node.js ≥ 22** (workflows CI sur Node 24, testé localement sur 22.22.3)
- **pnpm 12** (`corepack enable` puis `pnpm install`)
- Optionnel : compte Cloudflare gratuit (Workers + D1), compte GitHub, `wrangler` (devDependency)

---

## Mode 1 — Preview locale (0 €, 2 minutes)

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm run dev            # http://localhost:5173 — snapshot public/data/*.json
```

Variante production locale :

```bash
pnpm run build          # dist/
pnpm run preview        # serveur statique Vite (http://localhost:4173)
```

API locale identique au Worker (lecture des snapshots, ETag/304, CORS, `/rss.xml`) :

```bash
pnpm run build && pnpm run preview:api   # http://localhost:8788 (PORT=8788)
```

En preview locale : la sonde `./api/health` renvoie `ok:false` → badge « Snapshot vérifié ».
La synthèse IA (`POST /api/ai/summarize`) et `/api/admin/*` répondent proprement `503` / `401`
sans clé ni JWT Access.

### Vérifications

```bash
pnpm run typecheck          # tsc --noEmit
pnpm run typecheck:worker   # tsc -p cloudflare/tsconfig.json --noEmit
pnpm run test               # vitest : 80 tests (core, pipeline, front, SQL D1 réel)
pnpm run check:config       # YAML workflows, wrangler.jsonc, .env.example (14 contrôles)
pnpm run pipeline           # collecte réelle + reconstruction public/data/*.json
```

---

## Mode 2 — Cloudflare Workers + D1 (0 €, sans carte bancaire) — recommandé

Stack : Workers Static Assets + D1 (gratuits sans CB) + cron Worker + Hono.
**R2 est optionnel** (carte bancaire exigée même pour les 10 Go gratuits) : sans R2, `/img/*`
renvoie `503 r2_not_configured`.

### 2.1 Déployer le Worker

```bash
# 1) Connexion (ouvre le navigateur)
pnpm exec wrangler login

# 2) Créer la base D1
pnpm exec wrangler d1 create ai-radar-hub-db
#    -> copiez database_id dans cloudflare/wrangler.jsonc (champ d1_databases[0].database_id)

# 3) Appliquer le schéma (9 tables + 20 index + FTS5 + triggers)
pnpm exec wrangler d1 migrations apply ai-radar-hub-db --remote --config cloudflare/wrangler.jsonc

# 4) Build des assets statiques (servis par le binding ASSETS)
pnpm run build

# 5) Secrets (jamais dans wrangler.jsonc)
pnpm exec wrangler secret put RADAR_INGEST_TOKEN --config cloudflare/wrangler.jsonc
#    optionnels :
pnpm exec wrangler secret put GITHUB_DISPATCH_TOKEN --config cloudflare/wrangler.jsonc
pnpm exec wrangler secret put CF_ACCOUNT_ID --config cloudflare/wrangler.jsonc
pnpm exec wrangler secret put CF_API_TOKEN --config cloudflare/wrangler.jsonc

# 6) Variables non sensibles : éditez cloudflare/wrangler.jsonc
#    ALLOWED_ORIGINS, RADAR_VERSION, IMG_ALLOWED_HOSTS, ACCESS_TEAM_DOMAIN, ADMIN_AUD, GITHUB_REPO

# 7) Déploiement
pnpm exec wrangler deploy --config cloudflare/wrangler.jsonc
```

L'URL `https://ai-radar-hub.<compte>.workers.dev` sert le front, l'API `/api/*`, `/rss.xml`,
`/img/*` et le cron `17 */6 * * *`.

### 2.2 Automatiser la collecte (GitHub Actions)

Poussez le dépôt sur GitHub puis renseignez **Settings → Secrets and variables → Actions** :

| Type | Nom | Rôle |
|---|---|---|
| Secret | `RADAR_INGEST_URL` | URL du Worker (sans slash final) |
| Secret | `RADAR_INGEST_TOKEN` | Même valeur que le secret Worker (`POST /api/ingest`) |
| Secret | `CLOUDFLARE_API_TOKEN` | Déploiement (Workers + D1) ; absent = déploiement ignoré |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | Compte Cloudflare |
| Secret | `OPENROUTER_API_KEY` | **Traduction FR prioritaire 1** (modèles `:free`) |
| Secret | `CF_ACCOUNT_ID` / `CF_API_TOKEN` | Traduction FR prioritaire 2 (Workers AI `m2m100`) |
| Secret | `MYMEMORY_EMAIL` | Traduction FR prioritaire 3 (quota augmenté) |
| Secret | `NTFY_TOPIC` | Notifications push ntfy.sh |
| Secret | `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Notifications Telegram (optionnel) |
| Secret | `DISCORD_WEBHOOK_URL` | Notifications Discord (optionnel) |
| Variable | `ENABLE_SNAPSHOT_AUTO_COMMIT` | `true` = commit automatique de `public/data` |
| Variable | `OPENROUTER_TRANSLATE_MODEL` | Modèle `:free` de traduction (optionnel) |
| Variable | `NTFY_SERVER` | Défaut `https://ntfy.sh` |
| Variable | `VITE_SITE_URL` | URL publique pour canonical / `og:url` (Pages) |
| Variable | `VITE_API_BASE_URL` | URL du Worker pour le **mode hybride** Pages ↔ Worker |

Workflows fournis :

| Workflow | Déclencheur | Effet |
|---|---|---|
| `radar-sync.yml` | cron `23 */6 * * *` + manuel | `pnpm run pipeline` → tests → `POST /api/ingest` chunké → notifications → commit snapshot conditionnel |
| `deploy-cloudflare.yml` | push `main` (chemins front/worker) + manuel | typecheck worker → build → migrations D1 → `wrangler deploy` (conditionné au secret) |
| `deploy-gh-pages.yml` | push + cron `55 */6 * * *` | build statique (ou hybride) → publication GitHub Pages |
| `keepalive.yml` | cron `41 5 * * *` | ping `/api/health` du Worker |

**Traduction FR** : l'ordre est strict et sans clé bloquante —
`OpenRouter :free` (lot JSON, `OPENROUTER_API_KEY`) → `Workers AI m2m100` (`CF_ACCOUNT_ID` +
`CF_API_TOKEN`) → `MyMemory` (sans clé, cap 40 requêtes/run, 450 octets/chunk) → article laissé
`untranslated`. Le cache `translations-cache.json` évite toute retraduction.

**Anti-pause 60 jours** : le cron du Worker (`17 */6 * * *`) appelle `workflow_dispatch` sur
`radar-sync.yml` via `GITHUB_DISPATCH_TOKEN` (PAT fine-grained `actions:write`) et `GITHUB_REPO`
(`compte/dépôt`). Les crons GitHub s'arrêtent après 60 jours d'inactivité ; ce mécanisme les
relance.

### 2.3 Cloudflare Access (panneau admin `/api/admin/*`)

1. Cloudflare Zero Trust → **Access → Applications → Add a self-hosted application**.
2. Domaine : `ai-radar-hub.<compte>.workers.dev`, chemin `api/admin`.
3. Politique : `Allow` avec votre e-mail (ou votre groupe).
4. Copiez le **Team domain** (`<equipe>.cloudflareaccess.com`) dans `ACCESS_TEAM_DOMAIN` et
   l'**Application Audience (AUD)** dans `ADMIN_AUD` (variables `wrangler.jsonc`), puis redéployez.

Le Worker vérifie le JWT RS256 (`cf-access-jwt-assertion` ou `Authorization: Bearer`) via le
JWKS, `aud`, `exp`, `iss`. **Fail-closed** : configuration absente ou jeton invalide → `401`.

### 2.4 Notifications ntfy.sh (0 €, sans compte)

1. Choisissez un topic aléatoire difficile à deviner, ex. `radar-7f3c9a2e`.
2. GitHub → secret `NTFY_TOPIC=radar-7f3c9a2e` (variable `NTFY_SERVER` optionnelle).
3. Abonnez-vous dans l'app ntfy ou sur `https://ntfy.sh/radar-7f3c9a2e`.

Le workflow envoie les alertes `warn`/`crit` des dernières 12 h (6 max), ainsi qu'un message en
cas d'échec du job. Telegram et Discord s'activent de la même façon par variables d'environnement.
Le configurateur `#/alertes` génère les commandes et webhooks (copie seule, aucun envoi côté client).

### 2.5 R2 optionnel (proxy d'images `/img/*`)

```bash
# Nécessite une carte bancaire (même pour l'offre gratuite) — donc OPTIONNEL.
pnpm exec wrangler r2 bucket create ai-radar-snapshots
# Décommentez le bloc "r2_buckets" dans cloudflare/wrangler.jsonc puis :
pnpm exec wrangler deploy --config cloudflare/wrangler.jsonc
```

`IMG_ALLOWED_HOSTS` limite les domaines sources (anti-hotlink/SSRF). Sans R2 : `503` explicite.

---

## Mode 3 — GitHub Pages + DuckDNS (statique, 0 €)

1. **Settings → Pages → Source : GitHub Actions**.
2. Poussez sur `main` : `deploy-gh-pages.yml` construit `VITE_STATIC_MODE=true` (chemins
   `./assets/...`, `./data/...`) et publie `dist/`.
3. **DuckDNS** : créez un sous-domaine (ex. `mon-radar.duckdns.org`) et pointez son
   enregistrement **A** vers l'IP GitHub Pages `185.199.108.153` (autres IP officielles :
   `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, à ajouter si votre interface le
   permet). Via l'API DuckDNS :
   `https://www.duckdns.org/update?domains=mon-radar&token=<TOKEN>&ip=185.199.108.153&verbose=true`
4. **Settings → Pages → Custom domain** : saisissez `mon-radar.duckdns.org`, attendez la
   vérification DNS, puis cochez **Enforce HTTPS** (certificat Let's Encrypt automatique).
5. Optionnel : variable de dépôt `VITE_SITE_URL=https://mon-radar.duckdns.org` pour des balises
   `canonical`, `og:url` et `og:image` absolues.

Limites assumées du mode statique : pas de RSS serveur, pas de synthèse IA, pas d'admin
(désactivé/503), pas de collecte planifiée côté serveur (le snapshot livré est daté), et
`public/_headers` est **ignoré par GitHub Pages** (les en-têtes CSP s'appliquent sur Cloudflare
Pages/Workers et Netlify). Pour une CSP stricte en frontal de GitHub Pages, placez un Worker
Cloudflare devant le domaine.

---

## Mode hybride — GitHub Pages ↔ Worker

Le front interroge d'abord `GET {VITE_API_BASE_URL}/api/health` (ou `./api/health` si vide) ;
si l'API répond `ok:true`, toutes les données viennent de l'API paginée (200/page), sinon repli
automatique sur `./data/*.json` (validation Zod non bloquante). Badge : « API live »,
« Snapshot vérifié » ou « Hors-ligne ».

1. Définissez la **variable de dépôt** `VITE_API_BASE_URL=https://ai-radar-hub.<compte>.workers.dev`
   (le workflow `deploy-gh-pages.yml` passe alors `VITE_STATIC_MODE=false` et injecte l'URL).
2. Sur le Worker, ajoutez l'origine Pages dans `ALLOWED_ORIGINS` (origine seule, sans chemin) :
   `https://<compte>.github.io,https://mon-radar.duckdns.org`.
3. La CSP de `public/_headers` autorise déjà `connect-src 'self' https://*.workers.dev` ;
   adaptez-la si vous utilisez un domaine personnalisé pour le Worker.
4. Le CORS du Worker n'accepte jamais `*` sur `/api/ingest` ni `/api/admin/*`.

---

## Collecte locale optionnelle (`local-collector/`)

Pour les sondes HTTP réelles (IP résidentielle) et les transcriptions YouTube (jamais tentées
depuis le cloud) :

```bash
node local-collector/collect.mjs                 # dry-run (aucun réseau)
node local-collector/collect.mjs --probe         # sondes 200/429/402
RADAR_INGEST_URL=... RADAR_INGEST_TOKEN=... node local-collector/collect.mjs --probe --push
```

Détails : [`local-collector/README.md`](local-collector/README.md).

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — flux de données, modules, API, D1, sécurité
- [`docs/SOURCES_AND_LIMITS.md`](docs/SOURCES_AND_LIMITS.md) — 37 sources, pannes/exclusions, traduction, règle EEE, garde-fous DeepSeek 1214
- [`docs/CUSTOMIZATION.md`](docs/CUSTOMIZATION.md) — ajouter une source, un modèle, un thème, un tip, une route API
- [`CODEBUDDY.md`](CODEBUDDY.md) / [`AGENTS.md`](AGENTS.md) — conventions du dépôt
- [`MANIFEST.json`](MANIFEST.json) — inventaire, tailles, SHA-256 et état des gates

## Sécurité (résumé)

- **0 secret** dans le dépôt : `.env` ignoré, `.env.example` vide, scan regex (`sk-`, `ghp_`,
  `AKIA`, `AIza`, clés privées) → 0 hit.
- **0 sink XSS** : aucun `innerHTML` / `dangerouslySetInnerHTML` / `eval` sur données externes ;
  tout passe par JSX échappé ou `escapeHtml` (défense en profondeur).
- **SSRF** : `safeFetch` / `assertSafeUrl` bloquent IP privées, métadonnées cloud et schémas non
  HTTP(S) ; allowlist `IMG_ALLOWED_HOSTS` pour le proxy d'images.
- **Ingestion** : Bearer à comparaison temps constant (`401`/`503`), validation Zod complète,
  remplacement idempotent par `run_id`, limite de taille.
- **Admin** : JWT Cloudflare Access RS256/JWKS, `aud`/`exp`/`iss`, fail-closed.
- **En-têtes** : CSP stricte sans `unsafe-eval` (`script-src 'self'`), `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` (Worker + `public/_headers`).
- **Limites de boucle** : 2 tentatives max par erreur dans le pipeline ; aucun retry infini.

## Licence

[MIT](LICENSE) — données agrégées depuis des sources publiques, fournies « en l'état » sans
garantie de disponibilité ; vérifiez toujours les CGU de chaque fournisseur avant usage.
