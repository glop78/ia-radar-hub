# Machine à états — AI Radar Hub

## Phases et états
| Phase | États | Gate de sortie |
|---|---|---|
| P1_INIT_RESEARCH_DESIGN | S0_INIT -> S1_RESEARCH -> S2_ARCH_DESIGN | `.agent/PLAN.md` + `SOURCES_VERIFIED.json` + `state.json` cohérents |
| P2_SCAFFOLD_AND_DATA_PIPELINE | S3_SCAFFOLD -> S4_DATA_PIPELINE | `pnpm install` + `tsc --noEmit` + tests parsers/dédup/SSRF/XSS verts |
| P3_EDGE_BACKEND_AND_AUTOMATION | S5_CLOUDFLARE_EDGE -> S8_WORKFLOWS_LOCAL | typecheck worker + tests Hono (401/200 ingest, free-models.json) + YAML valides |
| P4_FRONTEND_COMPLETE_APP | S6A_DESIGN_SYSTEM_AND_M1_M3 -> S6B_M4_M7_AND_PWA | `pnpm run build` exit 0 (edge + static), 0 erreur TS |
| P5_QA_SECURITY_DOCS_FINAL | S9_SECURITY_QA -> S10_DOCS -> S11_DONE | tests complets verts, 0 secret, docs FR, MANIFEST.json |

## Transitions
Chaque phase se termine par mise à jour de `state.json` (phase suivante, `completed_states`), `WORKLOG.md` et `HANDOFF.md`. L'utilisateur répond « continuer ».

## Verification Gates (obligatoires)
1. `pnpm run typecheck` -> exit 0.
2. `pnpm run test` -> tous verts.
3. `pnpm run build` -> `dist/index.html` présent.
4. `VITE_STATIC_MODE=true pnpm run build` -> `dist/index.html` présent.
5. Scan secrets : `grep -rE "(sk-|ghp_|AKIA|AIza|Bearer [A-Za-z0-9])"` hors exemples -> 0 hit réel.
6. Taille hors `node_modules` < 30 Mo.

## Disjoncteurs anti-boucle
- Compteur par signature d'erreur dans `loop_retry_counts` (`state.json`).
- 2 tentatives max sur une même erreur. 3e -> cause exacte dans `WORKLOG.md` + contournement documenté, puis on avance.
- Jamais de réécriture « cosmétique » d'un fichier qui passe ses gates.

## Reprise post-compaction
1. Lire `.agent/HANDOFF.md` (< 55 lignes) -> état instantané.
2. Lire `.agent/state.json` -> `current_phase`, `next_action`.
3. Lire `.agent/PLAN.md` pour les décisions figées (ne pas les remettre en cause sans échec exécutable).
4. Reprendre `next_action` sans re-planifier.
