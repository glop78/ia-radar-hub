import { useMemo, useState } from 'react';
import {
  Bell,
  Clock,
  Copy,
  Info,
  Warning,
} from '@phosphor-icons/react';
import { useData } from '@/data/store';
import { formatDate, formatNumber, relativeTime } from '@/lib/format';
import { ALERT_KIND_LABELS, ALERT_SEVERITY_TONES } from '@/lib/labels';
import { Badge, CopyButton, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { CodeBlock } from '@/components/CodeBlock';
import type { Alert } from '@/data/types';

const CHANNELS = [
  { id: 'ntfy', label: 'ntfy.sh' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'discord', label: 'Discord' },
  { id: 'webhook', label: 'Webhook' },
] as const;

type ChannelId = (typeof CHANNELS)[number]['id'];

function randomTopic(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return `ai-radar-${out}`;
}

function countdown(expiresAt: string | null, now: number): { label: string; tone: 'ok' | 'warn' | 'crit' | 'muted' } {
  if (!expiresAt) return { label: 'Durée non garantie', tone: 'muted' };
  const t = Date.parse(expiresAt);
  if (Number.isNaN(t)) return { label: 'Date invalide', tone: 'muted' };
  const days = Math.ceil((t - now) / 86_400_000);
  if (days < 0) return { label: 'Expirée', tone: 'crit' };
  if (days === 0) return { label: 'Expire aujourd’hui', tone: 'warn' };
  if (days <= 7) return { label: `J-${days}`, tone: 'warn' };
  return { label: `J-${days}`, tone: 'ok' };
}

function ChannelConfig({ channel, alerts }: { channel: ChannelId; alerts: Alert[] }) {
  const [topic, setTopic] = useState(randomTopic);
  const [chatId, setChatId] = useState('<CHAT_ID>');
  const [webhookUrl, setWebhookUrl] = useState('https://discord.com/api/webhooks/<ID>/<TOKEN>');
  const [customUrl, setCustomUrl] = useState('https://example.org/hooks/ai-radar');

  const sample = alerts.slice(0, 3).map((a) => ({ id: a.id, kind: a.kind, severity: a.severity, title: a.title }));
  const payload = JSON.stringify({ source: 'ai-radar-hub', count: sample.length, alerts: sample }, null, 2);

  const configs: Record<ChannelId, { code: string; note: string }> = {
    ntfy: {
      code: `# Topic aléatoire (ne réutilisez pas un topic public connu)
TOPIC="${topic}"

# Test manuel
curl -s -d "AI Radar Hub : ${alerts.length} alertes actives (${alerts[0]?.title ?? 'promo'})" \\
  "https://ntfy.sh/$TOPIC"

# GitHub Actions : renseigner le secret NTFY_TOPIC=${topic}`,
      note: 'ntfy.sh est gratuit et sans compte. Générez un topic aléatoire, ne le partagez pas publiquement.',
    },
    telegram: {
      code: `# 1) Créer un bot via @BotFather, puis définir les secrets GitHub :
#    TELEGRAM_BOT_TOKEN=...   TELEGRAM_CHAT_ID=${chatId}
# 2) Test manuel
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \\
  -H "Content-Type: application/json" \\
  -d '{"chat_id":"${chatId}","text":"AI Radar Hub : ${alerts.length} alertes actives"}'

# Payload JSON complet (envoyé par scripts/ci/notify-alerts.mjs)
# ${payload.replace(/\n/g, '\n# ')}`,
      note: 'Le token bot est un secret : jamais dans le dépôt, uniquement en GitHub Secrets.',
    },
    discord: {
      code: `# Webhook Discord (Salon > Paramètres > Intégrations > Webhooks)
WEBHOOK="${webhookUrl}"

curl -s -X POST "$WEBHOOK" \\
  -H "Content-Type: application/json" \\
  -d '{"content":"AI Radar Hub : ${alerts.length} alertes actives — ${(alerts[0]?.title ?? '').replace(/"/g, '\\"')}"}'

# Secret GitHub : DISCORD_WEBHOOK_URL`,
      note: 'Un webhook Discord peut être supprimé par quiconque le connaît : stockez-le en secret CI.',
    },
    webhook: {
      code: `# Endpoint générique (POST JSON)
curl -s -X POST "${customUrl}" \\
  -H "Content-Type: application/json" \\
  -d '${payload.replace(/'/g, "'\\''")}'

# Secret GitHub : WEBHOOK_URL (optionnel, non requis par le workflow fourni)`,
      note: 'Payload strictement dérivé des alertes du snapshot. Aucune donnée personnelle incluse.',
    },
  };

  const cfg = configs[channel];

  return (
    <div className="space-y-2.5">
      {channel === 'ntfy' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[220px]">
            <span className="mono-label">Topic aléatoire</span>
            <input className="input mt-1 font-mono" value={topic} onChange={(e) => setTopic(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={() => setTopic(randomTopic())}>
            Régénérer
          </button>
        </div>
      )}
      {channel === 'telegram' && (
        <label className="block max-w-xs">
          <span className="mono-label">Chat ID</span>
          <input className="input mt-1 font-mono" value={chatId} onChange={(e) => setChatId(e.target.value)} />
        </label>
      )}
      {channel === 'discord' && (
        <label className="block">
          <span className="mono-label">URL du webhook (exemple à remplacer)</span>
          <input className="input mt-1 font-mono" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
        </label>
      )}
      {channel === 'webhook' && (
        <label className="block">
          <span className="mono-label">URL cible</span>
          <input className="input mt-1 font-mono" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} />
        </label>
      )}
      <CodeBlock code={cfg.code} label={`Configuration ${CHANNELS.find((c) => c.id === channel)?.label}`} maxHeight="260px" />
      <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted">
        <Info size={12} className="mt-0.5 shrink-0" /> {cfg.note}
      </p>
    </div>
  );
}

export function Alerts() {
  const { data, status, error, reload } = useData();
  const [kind, setKind] = useState<string>('all');
  const [channel, setChannel] = useState<ChannelId>('ntfy');

  const now = Date.now();

  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of data?.alerts ?? []) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data?.alerts]);

  const alerts = useMemo(() => {
    const list = data?.alerts ?? [];
    const filtered = kind === 'all' ? list : list.filter((a) => a.kind === kind);
    return [...filtered].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [data?.alerts, kind]);

  if (status === 'error' && !data) {
    return <EmptyState title="Alertes indisponibles" hint={error ?? 'Erreur de chargement.'} action={<button type="button" className="btn btn-primary mt-2" onClick={reload}>Réessayer</button>} />;
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-14 w-full" />
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 w-full" />)}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="M4 · Promos, ajouts, retraits"
        title="Alertes & promos"
        description={
          <>
            {formatNumber(data.alerts.length)} alertes issues du snapshot. Les comptes à rebours n’utilisent que les dates
            d’expiration réellement publiées ; sinon la durée est signalée comme non garantie.
          </>
        }
      />

      <div className="card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={`chip ${kind === 'all' ? 'chip-active' : ''}`} onClick={() => setKind('all')}>
            Toutes <span className="tnum font-mono">{data.alerts.length}</span>
          </button>
          {kinds.map(([k, count]) => (
            <button key={k} type="button" className={`chip ${kind === k ? 'chip-active' : ''}`} onClick={() => setKind(k)}>
              {ALERT_KIND_LABELS[k] ?? k} <span className="tnum font-mono">{count}</span>
            </button>
          ))}
        </div>
        {data.alerts.length > 0 && kinds.length === 1 && (
          <p className="mt-2 text-[11px] text-muted">
            Ce snapshot ne contient qu’un seul type d’alerte ({ALERT_KIND_LABELS[kinds[0]![0]] ?? kinds[0]![0]}) : les autres filtres restent disponibles pour les prochains diffs.
          </p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section aria-label="Timeline des alertes">
          <h2 className="mono-label mb-3 flex items-center gap-1.5">
            <Bell size={13} /> Timeline ({alerts.length})
          </h2>
          {alerts.length === 0 ? (
            <EmptyState title="Aucune alerte pour ce filtre" hint="Changez de type d’alerte ou consultez le diff quotidien." />
          ) : (
            <ol className="relative space-y-2.5 border-l border-line pl-4">
              {alerts.map((a) => {
                const cd = countdown(a.expires_at, now);
                return (
                  <li key={a.id} data-kbd-item className="relative">
                    <span
                      className={`absolute -left-[21px] top-3 h-2 w-2 rounded-full ring-4 ring-bg ${
                        a.severity === 'crit' ? 'bg-crit' : a.severity === 'warn' ? 'bg-warn' : 'bg-tech'
                      }`}
                      aria-hidden="true"
                    />
                    <article className="card p-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={ALERT_SEVERITY_TONES[a.severity] ?? 'tech'}>{ALERT_KIND_LABELS[a.kind] ?? a.kind}</Badge>
                        <Badge tone={cd.tone}>
                          <Clock size={10} /> {cd.label}
                        </Badge>
                        <span className="tnum ml-auto font-mono text-[10.5px] text-muted">{relativeTime(a.created_at)}</span>
                      </div>
                      <h3 className="mt-2 text-[13px] font-medium leading-snug text-fg">{a.title}</h3>
                      {a.detail && <p className="mt-1 text-[12px] leading-relaxed text-muted">{a.detail}</p>}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted">
                        <span className="font-mono">réf. {a.entity_ref || '—'}</span>
                        <span className="font-mono">{formatDate(a.created_at)}</span>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <div className="space-y-5">
          <section aria-label="Configurateur d'alertes">
            <h2 className="mono-label mb-3 flex items-center gap-1.5">
              <Warning size={13} /> Configurateur d’alertes (copie seule)
            </h2>
            <div className="card p-3.5">
              <div className="mb-3 flex flex-wrap gap-1.5">
                {CHANNELS.map((c) => (
                  <button key={c.id} type="button" className={`chip ${channel === c.id ? 'chip-active' : ''}`} onClick={() => setChannel(c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>
              <ChannelConfig channel={channel} alerts={data.alerts} />
            </div>
          </section>

          <section aria-label="Diff quotidien">
            <h2 className="mono-label mb-3 flex items-center gap-1.5">
              <Copy size={13} /> Diff quotidien des catalogues
            </h2>
            <div className="card p-3.5">
              {data.changelog.length === 0 ? (
                <p className="text-[12px] leading-relaxed text-muted">
                  Aucun changement détecté depuis le premier snapshot. Le diff compare chaque jour les catalogues (ajouts,
                  retraits, changements de quota) et alimente <code className="font-mono text-fg">changelog.json</code>.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.changelog.slice(0, 20).map((e) => (
                    <li key={e.id} className="flex items-start gap-2 py-2 text-[12px]">
                      <Badge tone={e.kind === 'added' ? 'ok' : e.kind === 'removed' ? 'crit' : 'warn'}>{e.kind}</Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[11px] text-fg">{e.entity_ref}</span>
                        <span className="text-[11px] text-muted">
                          {e.before ?? '—'} → {e.after ?? '—'} · {relativeTime(e.date)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
