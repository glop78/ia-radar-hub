import type { NewsItem } from '../../packages/core/src/schema';
import { safeLink } from '../../packages/core/src/security';

export function escapeXml(input: string): string {
  return (input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Retire les caractères de contrôle interdits en XML 1.0
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

function rfc822(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

export interface RssOptions {
  title: string;
  link: string;
  description: string;
  items: NewsItem[];
  tag?: string;
}

/** Génère un flux RSS 2.0 strictement échappé (aucune injection XML possible). */
export function buildRss(opts: RssOptions): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">');
  lines.push('<channel>');
  lines.push(`<title>${escapeXml(opts.title)}</title>`);
  lines.push(`<link>${escapeXml(opts.link)}</link>`);
  lines.push(`<description>${escapeXml(opts.description)}</description>`);
  lines.push('<language>fr</language>');
  lines.push(`<lastBuildDate>${rfc822(new Date().toISOString())}</lastBuildDate>`);
  lines.push(`<atom:link href="${escapeXml(opts.link)}" rel="self" type="application/rss+xml"/>`);

  for (const item of opts.items) {
    const url = safeLink(item.url);
    if (!url) continue;
    const title = opts.tag ? `[${opts.tag}] ${item.title}` : item.title;
    const desc = item.summary_fr || item.excerpt || item.summaryOriginal || '';
    lines.push('<item>');
    lines.push(`<title>${escapeXml(title)}</title>`);
    lines.push(`<link>${escapeXml(url)}</link>`);
    lines.push(`<guid isPermaLink="true">${escapeXml(url)}</guid>`);
    lines.push(`<pubDate>${rfc822(item.published_at)}</pubDate>`);
    lines.push(`<source url="${escapeXml(url)}">${escapeXml(item.source)}</source>`);
    lines.push(`<description>${escapeXml(desc.slice(0, 400))}</description>`);
    for (const tag of item.tags.slice(0, 6)) {
      lines.push(`<category>${escapeXml(tag)}</category>`);
    }
    lines.push('</item>');
  }

  lines.push('</channel>');
  lines.push('</rss>');
  return `${lines.join('\n')}\n`;
}
