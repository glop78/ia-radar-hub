# local-collector — collecte optionnelle depuis une IP résidentielle

Ce module est **entièrement optionnel**. Le pipeline GitHub Actions suffit pour les sources
Tier 1/2. Il sert uniquement à deux cas que le cloud ne peut pas faire proprement :

| Cas | Pourquoi hors cloud | Commande |
|---|---|---|
| Sondes réelles 200 / 429 / 402 des endpoints gratuits | Les IP datacenter sont souvent bloquées ou rate-limitées différemment | `node local-collector/collect.mjs --probe` |
| Transcriptions YouTube (yt-dlp) | YouTube réserve les transcriptions aux IP résidentielles (403/429 depuis le cloud) | `yt-dlp` installé localement |

## Utilisation

```bash
# 1) Dry-run (aucun réseau) — affiche le plan
node local-collector/collect.mjs

# 2) Sondes HTTP réelles (lecture seule, sans clé)
node local-collector/collect.mjs --probe

# 3) Envoi des mesures vers le Worker (dataset `health`, tier 3, verification_tier local_probe)
export RADAR_INGEST_URL="https://ai-radar-hub.<compte>.workers.dev"
export RADAR_INGEST_TOKEN="<secret>"
node local-collector/collect.mjs --probe --push
```

## Ce qui est envoyé

Uniquement des lignes de santé : `{ id, source, tier: 3, ok, http_status, ms, items, error, ran_at }`.
Aucune clé API, aucun contenu personnel, aucune donnée de navigation.

## Limites assumées

- Aucun scraping Reddit / X / Nitter (blacklist : API fermées, IP cloud 403).
- Les transcriptions YouTube ne sont **jamais** tentées depuis le cloud.
- `--dry-run` est le mode par défaut : rien ne part sans `--probe --push`.
