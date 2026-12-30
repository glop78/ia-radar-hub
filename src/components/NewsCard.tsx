import { useState } from 'react';
import { Clock, Eye, EyeSlash, Star } from '@phosphor-icons/react';
import { Badge } from './ui';
import { readingMinutes, relativeTime } from '@/lib/format';
import type { NewsItem } from '@/data/types';

export interface NewsGroup {
  primary: NewsItem;
  others: NewsItem[];
}

export function groupByCluster(items: NewsItem[]): NewsGroup[] {
  const map = new Map<string, NewsItem[]>();
  for (const n of items) {
    const arr = map.get(n.cluster_id) ?? [];
    arr.push(n);
    map.set(n.cluster_id, arr);
  }
  return [...map.values()]
    .map((arr) => {
      const sorted = [...arr].sort((a, b) => b.score - a.score || b.published_at.localeCompare(a.published_at));
      return { primary: sorted[0]!, others: sorted.slice(1) };
    })
    .sort((a, b) => b.primary.published_at.localeCompare(a.primary.published_at));
}

export function langBadge(n: NewsItem) {
  if (n.translationStatus === 'native_fr') return <Badge tone="ok">FR</Badge>;
  if (n.translationStatus === 'auto_fr') return <Badge tone="tech">Traduit FR</Badge>;
  return <Badge tone="muted">EN</Badge>;
}

export function NewsCard({
  group,
  onOpen,
  favorite,
  onFavorite,
  hidden,
  onHide,
}: {
  group: NewsGroup;
  onOpen: () => void;
  favorite: boolean;
  onFavorite: () => void;
  hidden: boolean;
  onHide: () => void;
}) {
  const n = group.primary;
  const [expanded, setExpanded] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const hasFr = Boolean(n.summary_fr || n.translationStatus === 'auto_fr');
  const title = showOriginal ? n.titleOriginal : n.title;
  const summary = showOriginal ? n.summaryOriginal || n.excerpt : n.summary_fr || n.summaryOriginal || n.excerpt;

  return (
    <article data-kbd-item className="card card-hover p-4 data-[kbd-active=true]:border-ok">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="font-medium text-fg">{n.source}</span>
        <span className="text-line">·</span>
        <span className="inline-flex items-center gap-1">
          <Clock size={11} /> {relativeTime(n.published_at)}
        </span>
        <span className="text-line">·</span>
        <span>{readingMinutes(summary || title)} min</span>
        {langBadge(n)}
        {group.others.length > 0 && (
          <button
            type="button"
            className="chip px-1.5 py-0 text-[10px]"
            onClick={() => setExpanded((v) => !v)}
            title="Voir les doublons regroupés"
          >
            +{group.others.length} doublon{group.others.length > 1 ? 's' : ''}
          </button>
        )}
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost px-1.5 py-1"
            onClick={onFavorite}
            aria-label={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            title={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          >
            <Star size={13} weight={favorite ? 'fill' : 'regular'} className={favorite ? 'text-warn' : ''} />
          </button>
          <button
            type="button"
            className="btn btn-ghost px-1.5 py-1"
            onClick={onHide}
            aria-label={hidden ? 'Afficher à nouveau' : 'Masquer'}
            title={hidden ? 'Afficher à nouveau' : 'Masquer'}
          >
            {hidden ? <Eye size={13} /> : <EyeSlash size={13} />}
          </button>
        </span>
      </div>

      <button type="button" className="mt-2 block w-full text-left" onClick={onOpen}>
        <h2 className="text-[14.5px] font-medium leading-snug text-fg hover:text-ok">{title}</h2>
        {summary && <p className="mt-1.5 line-clamp-3 text-[12.5px] leading-relaxed text-muted">{summary}</p>}
      </button>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {n.tags.slice(0, 5).map((t) => (
          <span key={t} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">
            #{t}
          </span>
        ))}
        {hasFr && n.lang === 'en' && (
          <button type="button" className="chip ml-auto px-2 py-0.5 text-[10.5px]" onClick={() => setShowOriginal((v) => !v)}>
            {showOriginal ? 'Voir en FR' : "Voir l'original"}
          </button>
        )}
      </div>

      {expanded && group.others.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-2.5">
          {group.others.map((o) => (
            <li key={o.id} className="flex items-baseline gap-2 text-[11.5px]">
              <span className="h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden="true" />
              <button type="button" className="min-w-0 flex-1 text-left text-muted hover:text-fg" onClick={onOpen}>
                <span className="line-clamp-1">{o.title}</span>
                <span className="text-[10.5px] text-muted"> — {o.source}, {relativeTime(o.published_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

