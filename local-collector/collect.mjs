#!/usr/bin/env node
/**
 * AI Radar Hub — collecteur local optionnel (IP résidentielle).
 *
 * À exécuter sur VOTRE machine (pas depuis une IP cloud) pour :
 *   1. sonder réellement les endpoints gratuits (HTTP 200 / 429 / 402) et produire
 *      des mesures `local_probe` ;
 *   2. extraire les transcriptions YouTube via yt-dlp (si installé) — interdit depuis
 *      les IP datacenter (blocage/403) ;
 *   3. pousser les résultats vers POST /api/ingest (dataset `health`).
 *
 * Par défaut : --dry-run (aucun envoi réseau de collecte, affiche seulement le plan).
 * Usage :
 *   node local-collector/collect.mjs                 # dry-run
 *   node local-collector/collect.mjs --probe         # sondes HTTP réelles
 *   node local-collector/collect.mjs --probe --push  # + envoi vers /api/ingest
 * Variables : RADAR_INGEST_URL, RADAR_INGEST_TOKEN (requis pour --push).
 */
import { execFileSync } from 'node:child_process';

const args = new Set(process.argv.slice(2));
const DRY = !args.has('--probe');
const PUSH = args.has('--push');
const BASE = (process.env.RADAR_INGEST_URL ?? '').replace(/\/+$/, '');
const TOKEN = (process.env.RADAR_INGEST_TOKEN ?? '').trim();

/** Endpoints gratuits à sonder (lecture seule, sans clé). */
const TARGETS = [
  { id: 'local_openrouter', source: 'OpenRouter (sonde locale)', url: 'https://openrouter.ai/api/v1/models' },
  { id: 'local_free_llm', source: 'Free-LLM (sonde locale)', url: 'https://free-llm.com/catalog.json' },
  { id: 'local_clawlabs', source: 'ClawLabsAI (sonde locale)', url: 'https://raw.githubusercontent.com/ClawLabsAI/free-ai-models/main/data/models.json' },
  { id: 'local_modelsdev', source: 'models.dev (sonde locale)', url: 'https://models.dev/api.json' },
];

/** Chaînes YouTube suivies (transcription uniquement si yt-dlp est présent). */
const YT_CHANNELS = [
  { name: 'OpenAI', channelId: 'UCXZCJLdBC09xxGZ6gcdrc6A' },
];

function hasYtDlp() {
  try {
    execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function probe(target) {
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(target.url, { method: 'GET', signal: controller.signal, headers: { accept: '*/*', 'user-agent': 'AIRadarHub-local/0.3' } });
    clearTimeout(timer);
    // On ne télécharge pas tout le corps : on lit juste le début.
    try {
      const reader = res.body?.getReader();
      if (reader) {
        await reader.read();
        await reader.cancel();
      }
    } catch {
      /* ignore */
    }
    return {
      id: target.id,
      source: target.source,
      tier: 3,
      ok: res.ok,
      http_status: res.status,
      ms: Date.now() - started,
      items: res.ok ? 1 : 0,
      error: res.ok ? null : `HTTP ${res.status}${res.status === 429 ? ' (quota)' : res.status === 402 ? ' (paiement requis)' : ''}`,
      ran_at: new Date().toISOString(),
    };
  } catch (err) {
    return {
      id: target.id,
      source: target.source,
      tier: 3,
      ok: false,
      http_status: null,
      ms: Date.now() - started,
      items: 0,
      error: err instanceof Error ? err.message : 'erreur réseau',
      ran_at: new Date().toISOString(),
    };
  }
}

function transcript(videoId) {
  try {
    const out = execFileSync('yt-dlp', ['--skip-download', '--write-auto-subs', '--sub-lang', 'fr,en', '--sub-format', 'json3', '--print', 'title', `https://www.youtube.com/watch?v=${videoId}`], {
      encoding: 'utf8',
      timeout: 30_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim().split('\n')[0] ?? '';
  } catch {
    return null;
  }
}

async function main() {
  console.log(`[local-collector] mode=${DRY ? 'dry-run' : 'probe'} push=${PUSH ? 'oui' : 'non'} yt-dlp=${hasYtDlp() ? 'disponible' : 'absent'}`);

  if (DRY) {
    console.log('[local-collector] cibles prévues :');
    for (const t of TARGETS) console.log(`  - ${t.source} -> ${t.url}`);
    for (const c of YT_CHANNELS) console.log(`  - YouTube ${c.name} (transcriptions via yt-dlp, jamais depuis une IP cloud)`);
    console.log('[local-collector] relancez avec --probe pour exécuter, --push pour envoyer vers /api/ingest.');
    return;
  }

  const runs = [];
  for (const t of TARGETS) {
    const r = await probe(t);
    runs.push(r);
    console.log(`[probe] ${r.ok ? 'OK ' : 'KO '} ${String(r.http_status ?? '---').padEnd(3)} ${r.ms}ms ${r.source}${r.error ? ` — ${r.error}` : ''}`);
  }

  if (hasYtDlp()) {
    const videoId = process.env.YT_VIDEO_ID;
    if (videoId) {
      const title = transcript(videoId);
      console.log(`[youtube] transcription ${videoId} : ${title ? `ok — ${title.slice(0, 80)}` : 'indisponible'}`);
    } else {
      console.log('[youtube] yt-dlp présent : définir YT_VIDEO_ID pour tester une transcription (jamais depuis une IP cloud).');
    }
  } else {
    console.log('[youtube] yt-dlp absent : transcriptions ignorées (npm i -g yt-dlp ou pip install youtube-transcript-api).');
  }

  if (!PUSH) {
    console.log('[local-collector] --push non demandé : aucune donnée envoyée.');
    return;
  }
  if (!BASE || !TOKEN) {
    console.error('[local-collector] RADAR_INGEST_URL et RADAR_INGEST_TOKEN requis pour --push.');
    process.exitCode = 1;
    return;
  }
  const res = await fetch(`${BASE}/api/ingest`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', 'x-radar-run': `local_${Date.now()}` },
    body: JSON.stringify({ dataset: 'health', items: runs, replace: false }),
  });
  console.log(`[local-collector] push health -> HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

main().catch((err) => {
  console.error('[local-collector] erreur', err);
  process.exit(1);
});
