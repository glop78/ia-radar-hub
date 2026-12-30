#!/usr/bin/env node
/**
 * Pousse les snapshots public/data/*.json vers le Worker (/api/ingest), par dataset
 * et par tranches (models : 100 entrées par requête, la première avec replace=true).
 * Variables requises : RADAR_INGEST_URL, RADAR_INGEST_TOKEN.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = (process.env.RADAR_INGEST_URL ?? '').replace(/\/+$/, '');
const TOKEN = (process.env.RADAR_INGEST_TOKEN ?? '').trim();
if (!BASE || !TOKEN) {
  console.error('[push-ingest] RADAR_INGEST_URL et RADAR_INGEST_TOKEN sont requis.');
  process.exit(1);
}

const DATA = resolve(process.cwd(), 'public', 'data');
const RUN_ID = `gh_${process.env.GITHUB_RUN_ID ?? Date.now()}`;

const read = (name) => JSON.parse(readFileSync(resolve(DATA, name), 'utf8'));

async function post(payload) {
  const res = await fetch(`${BASE}/api/ingest`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
      'x-radar-run': RUN_ID,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function sendDataset(dataset, items, { chunk = 0 } = {}) {
  const size = chunk > 0 ? chunk : items.length || 1;
  let total = 0;
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    const replace = i === 0;
    const out = await post({ dataset, items: slice, replace });
    total += out.datasets?.[dataset]?.inserted ?? 0;
    console.log(`[push-ingest] ${dataset} ${i + slice.length}/${items.length} (replace=${replace})`);
  }
  return total;
}

const plan = [
  ['models', () => read('models.json').models ?? [], { chunk: 100 }],
  ['providers', () => read('providers.json').providers ?? [], { chunk: 100 }],
  ['news', () => read('news.json').items ?? [], { chunk: 100 }],
  ['changelog', () => read('changelog.json').entries ?? [], { chunk: 200 }],
  ['alerts', () => read('alerts.json').alerts ?? [], { chunk: 200 }],
  ['tips', () => read('tips.json').tips ?? [], {}],
  ['health', () => read('health.json').runs ?? [], { chunk: 100 }],
];

let failed = false;
for (const [dataset, loader, opts] of plan) {
  try {
    const items = loader();
    const n = await sendDataset(dataset, items, opts);
    console.log(`[push-ingest] ${dataset} : ${n} entrées`);
  } catch (err) {
    failed = true;
    console.error(`[push-ingest] ÉCHEC ${dataset} : ${err.message}`);
  }
}

try {
  const meta = read('meta.json');
  await post({ meta });
  console.log('[push-ingest] meta : ok');
} catch (err) {
  failed = true;
  console.error(`[push-ingest] ÉCHEC meta : ${err.message}`);
}

process.exit(failed ? 1 : 0);
