import type { NewsItem } from '@/data/types';

/** Échappe strictement les caractères réservés XML 1.0. */
export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rfc822(date: string): string {
  const t = Date.parse(date);
  if (Number.isNaN(t)) return new Date().toUTCString();
  return new Date(t).toUTCString();
}

/**
 * Export OPML 2.0 : les actualités filtrées, regroupées par source.
 * Les titres sont échappés (aucune injection XML possible).
 */
export function buildOpml(items: NewsItem[], title = 'AI Radar Hub — Veille IA'): string {
  const bySource = new Map<string, NewsItem[]>();
  for (const item of items) {
    const list = bySource.get(item.source) ?? [];
    list.push(item);
    bySource.set(item.source, list);
  }
  const groups = [...bySource.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([source, list]) => {
      const children = list
        .sort((a, b) => b.published_at.localeCompare(a.published_at))
        .slice(0, 50)
        .map((n) => {
          const text = escapeXml(n.title.slice(0, 180));
          const desc = escapeXml((n.summary_fr || n.summaryOriginal || n.excerpt || '').slice(0, 280));
          return `      <outline type="link" text="${text}" title="${text}" htmlUrl="${escapeXml(n.url)}" description="${desc}" created="${escapeXml(rfc822(n.published_at))}" />`;
        })
        .join('\n');
      return `    <outline text="${escapeXml(source)}" title="${escapeXml(source)}">\n${children}\n    </outline>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${escapeXml(title)}</title>
    <dateCreated>${escapeXml(new Date().toUTCString())}</dateCreated>
    <dateModified>${escapeXml(new Date().toUTCString())}</dateModified>
    <ownerName>AI Radar Hub</ownerName>
    <docs>http://opml.org/spec2.opml</docs>
  </head>
  <body>
${groups}
  </body>
</opml>
`;
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Export OPML/JSON compatible : nom de fichier daté. */
export function datedFilename(base: string, ext: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.${ext}`;
}
