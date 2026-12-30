import { XMLParser } from 'fast-xml-parser';
import { cleanText, cleanUrl, decodeEntities } from '../../packages/core/src/decode';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: false,
  trimValues: true,
  parseTagValue: false,
  cdataPropName: '__cdata',
});

export interface RawFeedItem {
  title: string;
  url: string;
  published_at: string;
  excerpt: string;
  author: string | null;
}

type Node = unknown;

function textOf(node: Node): string {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (typeof rec.__cdata === 'string') return rec.__cdata;
    if (typeof rec['#text'] === 'string') return rec['#text'];
    if (typeof rec['@_href'] === 'string') return rec['@_href'];
    const vals = Object.values(rec);
    if (vals.length > 0) return textOf(vals[0]);
  }
  return '';
}

function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function parseDate(raw: string): string | null {
  if (!raw) return null;
  const t = Date.parse(raw.trim());
  if (Number.isNaN(t)) return null;
  // Rejette les dates aberrantes (avant 2000 ou > +1 jour)
  if (t < Date.UTC(2000, 0, 1) || t > Date.now() + 86_400_000) return null;
  return new Date(t).toISOString();
}

function atomLink(entry: Record<string, unknown>): string {
  const links = toArray(entry.link as unknown);
  for (const l of links) {
    if (typeof l === 'string') return l;
    if (l && typeof l === 'object') {
      const rec = l as Record<string, unknown>;
      const rel = String(rec['@_rel'] ?? 'alternate');
      if (rel === 'alternate' && typeof rec['@_href'] === 'string') return rec['@_href'];
    }
  }
  const first = links[0];
  if (first && typeof first === 'object' && typeof (first as Record<string, unknown>)['@_href'] === 'string') {
    return String((first as Record<string, unknown>)['@_href']);
  }
  return typeof entry.id === 'string' ? entry.id : '';
}

function stripFeedSuffix(title: string, sourceName: string): string {
  const suffix = new RegExp(`\\s*[-–—|:]\\s*${sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
  return title.replace(suffix, '').trim();
}

/** Parse un flux RSS 2.0, RDF ou Atom en éléments normalisés. */
export function parseFeed(xml: string, sourceName = ''): RawFeedItem[] {
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xml) as Record<string, unknown>;
  } catch {
    return [];
  }
  if (!doc || typeof doc !== 'object') return [];

  const rss = doc.rss as Record<string, unknown> | undefined;
  const channel = (rss?.channel ?? doc.channel) as Record<string, unknown> | undefined;
  const feed = doc.feed as Record<string, unknown> | undefined;
  const rdf = doc['rdf:RDF'] as Record<string, unknown> | undefined;

  const out: RawFeedItem[] = [];

  const push = (titleRaw: string, urlRaw: string, dateRaw: string, descRaw: string, authorRaw: string) => {
    const title = stripFeedSuffix(cleanText(decodeEntities(titleRaw), 200), sourceName);
    const url = cleanUrl(decodeEntities(urlRaw));
    const date = parseDate(dateRaw);
    if (!title || !url || !date) return;
    const excerpt = cleanText(descRaw, 320);
    const author = cleanText(authorRaw, 80) || null;
    out.push({ title, url, published_at: date, excerpt, author });
  };

  if (channel) {
    for (const item of toArray(channel.item as unknown)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const desc = textOf(rec.description) || textOf(rec['content:encoded']) || textOf(rec.summary);
      push(
        textOf(rec.title),
        textOf(rec.link) || textOf(rec.guid),
        textOf(rec.pubDate) || textOf(rec['dc:date']) || textOf(rec.published) || textOf(rec.updated),
        desc,
        textOf(rec['dc:creator']) || textOf(rec.author),
      );
    }
  }

  if (rdf) {
    for (const item of toArray(rdf.item as unknown)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      push(
        textOf(rec.title),
        textOf(rec.link) || textOf(rec['@_rdf:about']),
        textOf(rec['dc:date']) || textOf(rec.pubDate),
        textOf(rec.description) || textOf(rec['content:encoded']),
        textOf(rec['dc:creator']),
      );
    }
  }

  if (feed) {
    for (const entry of toArray(feed.entry as unknown)) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const desc = textOf(rec.summary) || textOf(rec.content);
      push(
        textOf(rec.title),
        atomLink(rec),
        textOf(rec.published) || textOf(rec.updated),
        desc,
        textOf(rec.author),
      );
    }
  }

  // Dédoublonne par URL et trie par date décroissante.
  const seen = new Set<string>();
  const unique = out.filter((i) => (seen.has(i.url) ? false : (seen.add(i.url), true)));
  return unique.sort((a, b) => b.published_at.localeCompare(a.published_at));
}
