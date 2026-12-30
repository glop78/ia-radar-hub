# Sources, règles et limites — AI Radar Hub

Snapshot livré : `generated_at = 2026-12-30T13:51:26.278Z`, `reference_date = 2026-12-30`.
Chiffres clés : **788 modèles**, **127 fournisseurs**, **198 actualités**, **41 alertes**,
**14 astuces**, **37 sources** suivies (**34 OK**, **3 désactivées**).

Aucune donnée n'est inventée : chaque fiche porte `verification_tier`, `source_url`,
`checked_at`, `evidence_excerpt`, `data_policy`, `card_requirement`, `eea_status`, `expires_at`.
Quand l'information n'est pas documentée par l'éditeur, la valeur reste `unknown`.

## 1. Sources actives (34 OK)

| Famille | Exemples de sources | Tier | Statut |
|---|---|---|---|
| Catalogues API | OpenRouter `/api/v1/models`, Free-LLM `catalog.json`, ClawLabsAI `models.json`, models.dev `api.json`, LiteLLM prices | 1 | OK (HTTP 200) |
| Harnais (GitHub Releases `.atom`) | OpenCode, Codex CLI, Cline, Goose, Kilo Code, OpenHands, Pi, Qwen Code, Zoo Code, CodeWhale, DeepSeek Harness, Hermes Agent, OmniRoute | 1 | OK (5 items/source) |
| Actualités tech EN | OpenAI, Google DeepMind, Google AI, Hugging Face, NVIDIA, AWS ML, arXiv cs.AI, Simon Willison, ML Mastery | 2 | OK (18 items/source) |
| Actualités tech FR | ActuIA, Korben, Next.ink, Numerama | 2 | OK |
| YouTube | OpenAI (YouTube) — titre + description uniquement | 2 | OK |
| Hacker News | HN Algolia (`LLM`, `open source model`) | 1 | OK (repli de hnrss) |

Le détail par source (statut HTTP, latence, nombre d'items, erreur éventuelle) est publié dans
`public/data/health.json` et affiché dans `#/statut`.

## 2. Sources désactivées ou exclues (fin 2026)

| Source | Problème constaté | Décision |
|---|---|---|
| MIT News — CSAIL | Page HTML « Client Challenge » servie en **HTTP 200** (protection anti-bot), aucun élément RSS | **Désactivée** (comptée en échec explicite dans `health.json`) — pas de contournement |
| Siècle Digital | **HTTP 403** anti-bot, y compris avec un User-Agent navigateur | **Désactivée** |
| Import AI (Substack) | **HTTP 403** sur les runners CI Azure (Substack bloque les IP datacenter) | **Désactivée** |
| hnrss.org | **HTTP 502** | Remplacée par **HN Algolia** (API JSON publique sans clé) |
| Reddit / X / Nitter | API fermées, IP cloud bloquées en 403 | **Non scrapés** par conception |
| Transcriptions YouTube | Réservées aux IP résidentielles (403/429 depuis le cloud) | **Jamais tentées depuis le cloud** ; option `local-collector/` + `yt-dlp` en local |
| GitHub Releases API | Rate limit 60 req/h non authentifié | Flux **`.atom`** privilégié (pas de quota API) |
| models.dev intégral | ~10 890 modèles | Plafonné à **200 modèles à coût nul** par run, fournisseurs `md-*` |
| Epoch AI CSV | Fichier volumineux | Échantillonné (cap 8 Mo) lorsqu'il est utilisé |

Les sources désactivées restent visibles dans `#/statut` avec leur motif exact : l'absence de
données est signalée, jamais masquée.

**Filtre mots-clés (flux généralistes)** : matching par **frontières de mots Unicode** après
normalisation (minuscules, sans accents). `ia`/`ai` ne matchent plus à l'intérieur de
« familial », « faille », « généalogique » ou « Dubaï ». Pour Numerama, Korben et Next.ink, il
faut **au moins 1 mot-clé IA fort dans le titre OU 2 mots-clés distincts** (titre + chapô).
Les exports automatisés (« Exportation du catalogue OmniRoute Radar », « catalog export ») sont
exclus. Le briefing du snapshot livré ne contient ni « House of the Dragon » ni « ASUS Touchpad ».

## 3. Traduction FR des actualités

Ordre strict, chaque étage est optionnel et ne bloque jamais le suivant :

1. **OpenRouter `:free`** — si `OPENROUTER_API_KEY` est défini (lot JSON, modèle
   `OPENROUTER_TRANSLATE_MODEL` ou défaut `:free`). Priorité 1 recommandée.
2. **Cloudflare Workers AI** (`@cf/meta/m2m100-1.2b`) — si `CF_ACCOUNT_ID` + `CF_API_TOKEN`
   sont définis (plafond 30 textes/run).
3. **MyMemory** — sans clé, mais quota journalier partagé : **HTTP 429** (quota épuisé) et
   **HTTP 403** (IP cloud) sont fréquents. Découpage strict ≤ 450 octets UTF-8, plafond
   **40 requêtes/run**, `MYMEMORY_EMAIL` augmente le quota. Un 403/429 est toléré et bascule en
   « non traduit ».
4. **Non traduit** — l'article reste en `lang: 'en'`, `translationStatus: 'untranslated'`, et
   l'interface propose la bascule original ↔ FR quand une traduction existe.

Cache `public/data/translations-cache.json` (clé = hash URL + titre) : aucune retraduction.
Contrôle de cohérence bloquant dans le pipeline : `native_fr + auto_fr + untranslated = total`.
Snapshot livré : **198** actus = **32** `native_fr` + **24** `auto_fr` + **142** `untranslated`.

## 4. Règle EEE / RGPD — annotation honnête

Valeurs autorisées (Zod + `CHECK` D1) : `ok`, `personal_only_no_end_users`, `restricted`,
`unknown`.

**Principe** : on n'annote que ce que l'éditeur documente publiquement. Aucune conformité n'est
déduite d'une absence de mention, d'un pays d'origine ou d'une politique de données supposée.
La liste blanche est centralisée dans `packages/core/src/eea.ts` et appliquée à chaque run du
pipeline (`applyDocumentedEea`), donc reproductible.

| Cible | Statut | Justification documentée |
|---|---|---|
| Google AI Studio (fournisseur + 9 modèles) | `personal_only_no_end_users` | CGU Gemini API / AI Studio : palier gratuit destiné aux prototypes et à un usage personnel, hors mise à disposition d'utilisateurs finaux |
| OVHcloud AI Endpoints (fournisseur + 29 modèles) | `ok` | Offre opérée et hébergée dans l'Union européenne |
| Cloudflare Workers AI — 3 modèles phares gratuits | `ok` + `zdr` | Politique ZDR documentée pour ces modèles. Règle déterministe : top 3 `quality_score` de `cloudflare-workers-ai` dans le snapshot (`qwen3.8-27b`, `glm-4.7-flash`, `gpt-oss-20b`) |
| Tout le reste (747 modèles, 125 fournisseurs) | `unknown` | Aucun statut EEE documenté dans le snapshot |

Conséquences dans l'interface :

- Le filtre **EEE-RGPD** (`#/gratuits`) ne retient que `eea_status === 'ok'` → **32 modèles**
  (29 OVHcloud + 3 Cloudflare). Google AI Studio est volontairement exclu (statut
  `personal_only_no_end_users`, non compatible avec une mise à disposition d'utilisateurs finaux).
- Les 9 modèles Google affichent le badge « Perso uniquement », les 747 autres « EEE non vérifié ».
- Le fournisseur Cloudflare reste `unknown` au niveau fournisseur (seuls 3 modèles sont documentés).
- Les statuts sont stockés dans `models.json` / `providers.json` (`eea_status`, `data_policy`,
  `evidence_excerpt`) et servis tels quels par l'API (`?eea=ok`).

> Avant tout usage professionnel : relisez les CGU en vigueur du fournisseur et privilégiez une
> politique de données documentée `zdr` ou `no_training`. Cette annotation n'est pas un avis
> juridique.

## 5. DeepSeek-V4.1-Flash-1214 — garde-fous documentés

Le générateur (`#/generateur`) et les astuces (`#/astuces`) reprennent les retours terrain de
décembre 2026 :

- **Épingler le checkpoint `1214`** : l'alias API `deepseek-flash` est muable ; consignez la date
  du checkpoint dans votre configuration.
- **Mode thinking multi-tours** : renvoyer `reasoning_content` avec les messages
  `assistant` / `tool_calls`, sinon certains clients reçoivent **HTTP 400**.
- **Paramètres recommandés** : `temperature 1.0`, `top_p 1.0`, contexte jusqu'à **1 M**.
- **Fenêtres off-peak** : hors `01:00–04:00` et `06:00–10:00` UTC en semaine (~50 % moins cher,
  ~80 % de la semaine). La promo/checkpoint est documentée jusqu'au **31 décembre 2026** : à
  revérifier avant de s'appuyer dessus.
- Le fichier `litellm_config.yaml` généré inclut ces garde-fous en commentaires et une cascade
  `fallbacks` de modèles gratuits actifs sans carte bancaire.

## 6. Limites fonctionnelles assumées

| Limite | Comportement |
|---|---|
| R2 non configuré (carte bancaire requise) | `/img/*` renvoie `503 r2_not_configured` ; l'application reste pleinement fonctionnelle |
| Aucune clé LLM côté serveur | `POST /api/ai/summarize` → `503` avec message propre |
| Cloudflare Access non configuré | `/api/admin/*` → `401` fail-closed |
| Mode statique (GitHub Pages) | Pas de RSS serveur, pas de synthèse IA, admin désactivé, `_headers` ignoré |
| Snapshot daté | Les offres/promos peuvent changer ; chaque fiche indique `checked_at` et `expires_at` (sinon « durée non garantie ») |
| 2 sources désactivées | MIT News CSAIL, Siècle Digital — visibles dans `health.json` |
| Quotas gratuits | Affichés tels que documentés (RPM/RPD/TPM/TPD) ; en cas d'absence : « non documenté » |
| Palier 10 $ OpenRouter | Dépôt unique **optionnel** (1 000 RPD au lieu de 50) : l'offre de base reste `none` (sans CB) et porte le tag `topup_10` |

## 7. Niveaux de vérification

| `verification_tier` | Signification |
|---|---|
| `verified_api` | Confirmé par un appel direct à l'API publique du fournisseur |
| `official_rss` | Publié par le flux officiel de l'éditeur |
| `community_feed` | Flux ou catalogue communautaire (recoupé) |
| `web_lead` | Piste web non confirmée — à vérifier avant usage |
| `local_probe` | Mesure issue du collecteur local (`local-collector/`) |

## 8. Licence des données

Les données agrégées appartiennent à leurs éditeurs respectifs (OpenRouter, Free-LLM,
ClawLabsAI, models.dev, LiteLLM, flux RSS des médias et laboratoires, GitHub). Le code est sous
licence MIT ; les données sont fournies « en l'état », sans garantie de disponibilité ni
d'exactitude.
