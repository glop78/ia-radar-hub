# AGENTS.md — AI Radar Hub

Miroir synthétique cross-harnais (OpenCode, Pi, Codex, Cline, DeepSeek Harness).
Source de vérité : **`CODEBUDDY.md`** (règles Always) et **`.agent/PLAN.md`** (architecture).

## Démarrage rapide
1. Lire `.agent/HANDOFF.md` puis `.agent/state.json`.
2. Lire `CODEBUDDY.md`.
3. Reprendre `next_action` du state.

## Commandes
- `pnpm install`
- `pnpm run typecheck` | `pnpm run test` | `pnpm run build`
- `VITE_STATIC_MODE=true pnpm run build`
- `pnpm run pipeline`

## Contrats clés
- Sortie pipeline : `public/data/{models,providers,news,changelog,alerts,meta}.json`
- Chaque fiche porte : `verification_tier`, `source_url`, `checked_at`, `evidence_excerpt`, `data_policy`, `card_requirement`, `eea_status`, `expires_at`.
- API edge : `/api/health`, `/api/overview`, `/api/providers`, `/api/models`, `/api/free-models.json`, `/api/news`, `/api/changelog`, `/api/state`, `/api/ingest` (Bearer), `/api/admin/*` (JWT Access), `/rss.xml`, `/img/*`.

## Interdits
Secrets dans le dépôt, `innerHTML` sur contenu externe, scraping Reddit/X, SSRF, sur-analyse.
