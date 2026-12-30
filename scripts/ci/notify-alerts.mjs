#!/usr/bin/env node
/**
 * Notifie les nouvelles alertes (warn/crit des dernières 12 h) vers ntfy.sh,
 * Telegram et/ou Discord. Chaque canal est activé uniquement si ses variables existent.
 * Variables : NTFY_TOPIC (+ NTFY_SERVER), TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DATA = resolve(process.cwd(), 'public', 'data');
const NTFY_TOPIC = (process.env.NTFY_TOPIC ?? '').trim();
const NTFY_SERVER = (process.env.NTFY_SERVER ?? 'https://ntfy.sh').trim().replace(/\/+$/, '');
const TG_TOKEN = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
const TG_CHAT = (process.env.TELEGRAM_CHAT_ID ?? '').trim();
const DISCORD = (process.env.DISCORD_WEBHOOK_URL ?? '').trim();
const SYNC_STATUS = process.env.SYNC_STATUS ?? 'success';

let alerts = [];
try {
  const doc = JSON.parse(readFileSync(resolve(DATA, 'alerts.json'), 'utf8'));
  alerts = Array.isArray(doc.alerts) ? doc.alerts : [];
} catch {
  alerts = [];
}

const since = Date.now() - 12 * 3600_000;
const fresh = alerts
  .filter((a) => a && ['warn', 'crit'].includes(a.severity) && Date.parse(a.created_at) >= since)
  .slice(0, 6);

const lines = [];
if (SYNC_STATUS !== 'success') lines.push(`⚠️ radar-sync : ${SYNC_STATUS}`);
if (fresh.length === 0 && lines.length === 0) {
  console.log('[notify] aucune alerte fraîche à envoyer.');
  process.exit(0);
}
if (fresh.length > 0) {
  lines.push(`AI Radar Hub — ${fresh.length} alerte(s) récente(s)`);
  for (const a of fresh) lines.push(`• [${a.severity}] ${a.title}`);
}
const message = lines.join('\n');

async function send(name, fn) {
  try {
    await fn();
    console.log(`[notify] ${name} : envoyé`);
  } catch (err) {
    console.error(`[notify] ${name} : échec — ${err.message}`);
  }
}

if (NTFY_TOPIC) {
  await send('ntfy', async () => {
    const res = await fetch(`${NTFY_SERVER}/${encodeURIComponent(NTFY_TOPIC)}`, {
      method: 'POST',
      headers: { Title: 'AI Radar Hub', Priority: fresh.some((a) => a.severity === 'crit') ? '5' : '3', Tags: 'robot' },
      body: message,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  });
}

if (TG_TOKEN && TG_CHAT) {
  await send('telegram', async () => {
    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT, text: message, disable_web_page_preview: true }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  });
}

if (DISCORD) {
  await send('discord', async () => {
    const res = await fetch(DISCORD, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: message.slice(0, 1900) }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  });
}
