# Personnalisation — AI Radar Hub

Toutes les modifications se font dans le dépôt, puis :

```bash
pnpm run typecheck && pnpm run test && pnpm run build
```

## 1. Ajouter ou retirer une source d'actualités

Fichier : `scripts/pipeline/feeds.ts` (tableaux `FR_FEEDS`, `EN_FEEDS`, `YOUTUBE_FEEDS`).

```ts
{
  id: 'mon_media',                 // identifiant unique (visible dans health.json)
  name: 'Mon Média',               // libellé affiché dans #/statut
  url: 'https://exemple.fr/feed.xml',
  kind: 'rss',                     // 'rss' | 'youtube'
  tier: 2,
  lang: 'fr',
  maxPerFeed: 18,
}
```

- Pour désactiver une source sans la supprimer : ajoutez `disabled: 'motif honnête'` ; elle
  apparaîtra en échec explicite dans `health.json` (comme MIT News CSAIL et Siècle Digital).
- Les sources doivent être publiques, sans clé, et respecter `robots.txt`.
- Lancez `pnpm run pipeline -- --no-translate` pour tester la collecte sans consommer de quota
  de traduction.

## 2. Ajouter un fournisseur / modèle au catalogue

Le catalogue est reconstruit par le pipeline depuis OpenRouter, Free-LLM, ClawLabsAI,
models.dev et LiteLLM. Pour une offre non couverte :

1. Ajoutez un collecteur dans `scripts/pipeline/sources/` en retournant des objets conformes à
   `ModelOfferSchema` (`packages/core/src/schema.ts`).
2. Enregistrez-le dans `scripts/pipeline/index.ts` (dans le `Promise.all` de collecte).
3. Renseignez toujours la provenance : `verification_tier`, `source_url`, `checked_at`,
   `evidence_excerpt` ; laissez `unknown` si l'information n'est pas documentée.
4. `pnpm run pipeline` puis `pnpm run test` (les tests pipeline vérifient les schémas).

Pour un simple ajout manuel ponctuel, éditez `public/data/models.json` et
`public/data/free-models.json` en respectant le schéma — puis relancez `pnpm run build`.

## 3. Annotation EEE / RGPD

Fichier : `packages/core/src/eea.ts`.

- `DOCUMENTED_PROVIDER_EEA` : statut appliqué à toutes les offres d'un fournisseur
  (`google-ai-studio`, `ovh-ai`).
- `DOCUMENTED_MODEL_EEA` : statut de modèles précis (`cloudflare-workers-ai/…`).

N'ajoutez une entrée **que** si l'éditeur documente publiquement le statut (CGU, page
« data usage »). Citez la source dans `evidence` et `doc_url`, puis relancez le pipeline pour
propager l'annotation. La règle est détaillée dans `docs/SOURCES_AND_LIMITS.md` §4.

## 4. Ajouter une astuce (`#/astuces`)

Fichier : `scripts/pipeline/tips.ts` — tableau `TIPS` :

```ts
{
  id: 'tip_unique',
  title: 'Titre court',
  category: 'prompt',             // catégorie affichée en filtre
  body: 'Explication concrète, sans promesse non vérifiée.',
  action: 'Action immédiate à faire.',
  tags: ['gratuit', 'api'],
}
```

Puis `pnpm run pipeline` (ou éditez `public/data/tips.json` pour un test local).

## 5. Modifier le thème et les tokens visuels

Fichier : `src/styles.css` (Tailwind v4, tokens OKLCH dans `@theme`).

- Couleurs : variables `--background`, `--foreground`, `--card`, `--muted`, `--border`,
  `--accent`, tons `ok` / `warn` / `crit` / `tech`.
- Thèmes : `[data-theme='dark']` (« Obsidian Technical », défaut) et
  `[data-theme='light']` (« Paper Engineering »).
- Polices auto-hébergées : imports `@fontsource-variable/*` dans `src/main.tsx` ou
  `src/styles.css`. Aucun CDN externe (CSP `font-src 'self'`).
- Composants utilitaires : `.card`, `.btn`, `.chip`, `.input`, `.code-wrap`, `.prose-read`,
  `.tnum` (chiffres tabulaires), `.mono-label`.

## 6. Ajuster les bandes, paliers et scores

- Fournisseurs de confiance (bonus directs/officiels) : `TRUSTED_PROVIDER_SLUGS` dans
  `packages/core/src/scoring.ts`. Le score ajoute +8 (direct), +3 (quota documenté), +4
  (politique de données documentée) et -5 (proxy sans quota ni politique).
- Préréglages 1 clic de `#/gratuits` : `src/lib/presets.ts` (`PRESETS`, `matchesPreset`).
- Diversité : 1 modèle maximum par fournisseur dans chaque colonne « Top choix » (`pickTopByProvider`)
  et dans la cascade par défaut du générateur (`defaultGeneratorOptions`).
- Bandes de cartes (Permanent sans CB / Dépôt unique / Promo-Essai / Non documenté / Retiré) :
  `src/lib/brief.ts` (`BANDS`, `modelBand`, `isFreeNoCard`).
- Paliers de contexte et top picks par usage : `src/lib/brief.ts` (`contextBucket`,
  `selectBriefing`).
- Score qualité : `packages/core/src/scoring.ts` (`computeQualityScore`).
- Dédup : `packages/core/src/dedup.ts` ; clusters d'actualités : `packages/core/src/cluster.ts`.

Modifiez les tests correspondants dans `tests/core.test.ts` / `tests/pipeline.test.ts`.

## 7. Ajouter une route API

1. `cloudflare/src/worker.ts` : `app.get('/api/ma-route', async (c) => jsonResponse(c.req.raw, c.env, data, { cacheControl: CACHE.short }))`.
2. `cloudflare/src/db.ts` : requête D1 (réutilisez `qAll`/`qFirst`, pagination `limit`/`offset`).
3. `server/preview-proxy.ts` : même route sur les snapshots pour le mode local.
4. Frontend : `src/data/client.ts` (mode API) + repli `./data/*.json`.
5. `cloudflare/src/http.ts` : les en-têtes de sécurité et le CORS sont déjà appliqués par
   `jsonResponse`.

Toute nouvelle table ou colonne doit être ajoutée **à la fois** dans
`cloudflare/migrations/0001_init.sql` (ou une nouvelle migration `0002_*.sql`) et dans
`packages/core/src/schema.ts`.

## 8. Modifier le cron et les workflows

- Cron Worker : `cloudflare/wrangler.jsonc` → `triggers.crons` (`17 */6 * * *` par défaut).
- Collecte GitHub Actions : `.github/workflows/radar-sync.yml` → `cron: '23 */6 * * *'`
  (décalée de 6 min pour éviter la collision avec le cron Worker).
- Pages : `.github/workflows/deploy-gh-pages.yml` → `cron: '55 */6 * * *'`.
- Gardez les actions sur des tags officiels vérifiés et les permissions minimales : le script
  `pnpm run check:config` échoue sinon.

## 9. Traduction FR

- Modèle OpenRouter : variable `OPENROUTER_TRANSLATE_MODEL` (ou secret GitHub).
- Activer Workers AI : renseignez `CF_ACCOUNT_ID` + `CF_API_TOKEN` (et décommentez le binding
  `"ai": { "binding": "AI" }` dans `wrangler.jsonc` si vous passez par le Worker).
- Pour désactiver totalement la traduction : `pnpm run pipeline -- --no-translate`.
- Pour vider le cache : supprimez `public/data/translations-cache.json` (les articles seront
  retraduits au prochain run, dans la limite des quotas).

## 10. Notifications

- ntfy.sh : secret GitHub `NTFY_TOPIC` (+ variable `NTFY_SERVER`), topic aléatoire.
- Telegram : `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`.
- Discord : `DISCORD_WEBHOOK_URL`.
- Seuil et nombre d'alertes envoyées : `scripts/ci/notify-alerts.mjs` (12 h, `warn`/`crit`, 6 max).
- Le configurateur `#/alertes` ne fait que générer les commandes (aucune clé côté client).

## 11. Marque, SEO et hébergement

- Titre/description/OG : `index.html` (chemins relatifs `./favicon.svg`, `./og.svg`).
- URL canonique : définissez `VITE_SITE_URL` au build (ex.
  `https://compte.github.io/ai-radar-hub`) → `canonical`, `og:url`, `og:image` absolus.
- Icônes : `public/favicon.svg`, `public/og.svg`, `public/manifest.webmanifest`.
- Sous-dossier : `vite.config.ts` utilise `base: './'` ; ne remplacez jamais `./data` ou
  `./api` par des chemins absolus.
- En-têtes de sécurité : `public/_headers` (Cloudflare Pages / Workers Static Assets / Netlify)
  et `SECURITY_HEADERS` dans `cloudflare/src/http.ts`. Si vous utilisez un domaine custom pour
  le Worker en mode hybride, ajoutez-le à `connect-src` dans `public/_headers`.

## 12. Limites et garde-fous à ne pas casser

- 0 secret dans le dépôt ; `.env` ignoré ; `.env.example` sans valeur.
- Aucun `innerHTML` / `dangerouslySetInnerHTML` sur des données externes.
- Aucune source bloquée par anti-bot n'est contournée : on la désactive et on documente.
- Le pipeline tolère les pannes (une source en échec n'arrête pas le run) et plafonne les
  tentatives (2 max par erreur).
- Les fichiers de `src/` restent < 350 lignes ; les composants volumineux sont découpés.
