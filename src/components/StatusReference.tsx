export const EXCLUDED_SOURCES: Array<{ source: string; reason: string; alternative: string }> = [
  { source: 'Reddit (accès direct)', reason: '.json coupé en mai 2026, RSS coupés le 17 nov. 2026, API fermée aux nouveaux, IP cloud en 403', alternative: 'Google News RSS ciblé ou HN Algolia' },
  { source: 'X / Twitter (accès direct)', reason: 'Nitter 410 Gone (août–sept. 2026), XCancel suspendu, RSS.app retiré en nov. 2026', alternative: 'Blogs officiels des éditeurs uniquement' },
  { source: 'Transcriptions YouTube (cloud)', reason: 'Bloquées depuis les IP datacenter', alternative: 'local-collector/ sur IP résidentielle (yt-dlp)' },
  { source: 'Brave Search API', reason: 'Plus de palier gratuit sans carte bancaire', alternative: 'HN Algolia, flux RSS' },
  { source: 'GitHub Models', reason: 'Service retiré le 30 juil. 2026', alternative: 'OpenRouter :free, Free-LLM' },
  { source: 'Roo Code', reason: 'Dépôt archivé le 15 mai 2026', alternative: 'Zoo Code' },
  { source: 'Continue', reason: 'Passé en lecture seule en juin 2026', alternative: 'Cline, Kilo Code' },
  { source: 'Qwen OAuth gratuit', reason: 'Offre arrêtée le 15 avr. 2026', alternative: 'Qwen Code avec BYOK' },
  { source: 'Gemini CLI (login gratuit)', reason: 'Arrêté le 18 juin 2026', alternative: 'Antigravity CLI' },
  { source: 'Cerebras 1M tokens/jour', reason: 'Offre permanente terminée (essai 5 $/30 j avec CB, oct. 2026)', alternative: 'Autres offres sans CB du catalogue' },
  { source: 'Mistral Experiment API', reason: 'HTTP 402 en déc. 2026', alternative: 'Retirée du périmètre' },
  { source: 'hnrss.org', reason: 'HTTP 502 constaté le 30 déc. 2026', alternative: 'HN Algolia API (sans clé)' },
  { source: 'Siècle Digital', reason: 'HTTP 403 anti-bot y compris avec UA navigateur', alternative: 'Désactivé dans feeds.ts, noté dans health.json' },
  { source: 'MIT News — CSAIL', reason: 'Page HTML « Client Challenge » servie en HTTP 200 (0 élément RSS)', alternative: 'Désactivé dans feeds.ts, noté dans health.json' },
];

const BUDGET_ROWS: Array<[string, string, string]> = [
  ['Cloudflare Workers (Free)', '100 000 requêtes / jour', 'API + routage, cache ETag/304'],
  ['Workers Static Assets', 'Requêtes de fichiers statiques gratuites et illimitées', 'Sert dist/ sans coût'],
  ['D1 (SQLite)', '5 M lignes lues/jour · 100 000 lignes écrites/jour · 5 Go', 'db.batch() obligatoire, index sur filtres'],
  ['Workers AI', '10 000 Neurons / jour', 'Synthèse optionnelle plafonnée'],
  ['Cron Triggers', 'Inclus', 'Cron 17 */6 * * * → réveil GitHub Actions'],
  ['R2', '10 Go gratuits mais carte bancaire requise', 'Binding commenté ; /img/* renvoie 503'],
  ['GitHub Actions', 'Illimité sur dépôt public (runners standard)', 'Collecte lourde + déploiement'],
  ['ntfy.sh', 'Gratuit, sans compte', 'Alertes push (topic aléatoire)'],
];


export function ExcludedSourcesTable() {
  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin max-h-[360px] overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 bg-surface-2">
            <tr className="border-b border-line">
              {['Source', 'Raison', 'Alternative'].map((h) => <th key={h} className="mono-label px-3 py-2">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {EXCLUDED_SOURCES.map((e) => (
              <tr key={e.source} className="border-b border-line/60 align-top">
                <td className="px-3 py-2 text-[11.5px] font-medium text-fg">{e.source}</td>
                <td className="px-3 py-2 text-[11px] leading-snug text-muted">{e.reason}</td>
                <td className="px-3 py-2 text-[11px] leading-snug text-muted">{e.alternative}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BudgetTable() {
  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin max-h-[360px] overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 bg-surface-2">
            <tr className="border-b border-line">
              {['Service', 'Plafond gratuit', 'Usage dans le projet'].map((h) => <th key={h} className="mono-label px-3 py-2">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {BUDGET_ROWS.map(([service, limit, usage]) => (
              <tr key={service} className="border-b border-line/60 align-top">
                <td className="px-3 py-2 text-[11.5px] font-medium text-fg">{service}</td>
                <td className="px-3 py-2 text-[11px] leading-snug text-muted">{limit}</td>
                <td className="px-3 py-2 text-[11px] leading-snug text-muted">{usage}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
