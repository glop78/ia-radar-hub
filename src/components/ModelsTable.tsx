import { useMemo, useState } from 'react';
import { flexRender } from '@tanstack/react-table';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { CaretDown, CaretUp, CaretLeft, CaretRight, SquaresFour } from '@phosphor-icons/react';
import type { ModelOffer } from '@/data/types';
import { formatContext, formatNumber } from '@/lib/format';
import { CARD_LABELS, POLICY_LABELS, STATUS_LABELS } from '@/lib/labels';
import { Badge } from './ui';

function capabilityText(m: ModelOffer): string {
  const caps: string[] = [];
  if (m.tools) caps.push('tools');
  if (m.vision) caps.push('vision');
  if (m.reasoning) caps.push('raisonnement');
  if (m.structured_output) caps.push('JSON');
  return caps.join(' · ') || 'texte';
}

type SortingState = Array<{ id: string; desc: boolean }>;
interface PaginationState {
  pageIndex: number;
  pageSize: number;
}

const COLUMNS: LegacyColumnDef<ModelOffer>[] = [
  {
    accessorKey: 'name',
    header: 'Modèle',
    cell: ({ row }) => (
      <div className="min-w-[180px] max-w-[280px]">
        <p className="truncate text-[12.5px] font-medium text-fg">{row.original.name}</p>
        <p className="truncate font-mono text-[10.5px] text-muted">{row.original.id}</p>
      </div>
    ),
  },
  {
    accessorKey: 'provider',
    header: 'Provider',
    cell: ({ row }) => <span className="text-[12px] text-muted">{row.original.provider}</span>,
  },
  {
    accessorKey: 'context_tokens',
    header: 'Contexte',
    cell: ({ row }) => (
      <span className="tnum font-mono text-[12px]">{formatContext(row.original.context_tokens)}</span>
    ),
  },
  {
    id: 'caps',
    header: 'Capacités',
    cell: ({ row }) => <span className="text-[11.5px] text-muted">{capabilityText(row.original)}</span>,
  },
  {
    id: 'quota',
    header: 'Quota',
    cell: ({ row }) => (
      <span className="text-[11.5px] text-muted">{row.original.rate_limit ?? row.original.daily_limit ?? '—'}</span>
    ),
  },
  {
    accessorKey: 'card_requirement',
    header: 'CB',
    cell: ({ row }) => {
      const info = CARD_LABELS[row.original.card_requirement];
      return <Badge tone={info.tone}>{info.label}</Badge>;
    },
  },
  {
    accessorKey: 'data_policy',
    header: 'Politique données',
    cell: ({ row }) => {
      const info = POLICY_LABELS[row.original.data_policy];
      return <Badge tone={info.tone}>{info.label}</Badge>;
    },
  },
  {
    accessorKey: 'quality_score',
    header: 'Score',
    cell: ({ row }) => (
      <span className="tnum font-mono text-[12px] text-ok">{row.original.quality_score.toFixed(1)}</span>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Statut',
    cell: ({ row }) => {
      const info = STATUS_LABELS[row.original.status];
      return <Badge tone={info.tone}>{info.label}</Badge>;
    },
  },
  {
    id: 'actions',
    header: '',
    cell: ({ row }) => (
      <button
        type="button"
        className="btn px-2 py-1 text-[11px]"
        onClick={() => row.original && undefined}
        data-open-model={row.original.id}
      >
        Détail
      </button>
    ),
  },
];

export function ModelsTable({
  models,
  onOpen,
}: {
  models: ModelOffer[];
  onOpen: (id: string) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'quality_score', desc: true }]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 25 });

  const columns = useMemo<LegacyColumnDef<ModelOffer>[]>(
    () =>
      COLUMNS.map((col) =>
        col.id === 'actions'
          ? {
              ...col,
              cell: ({ row }) => (
                <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => onOpen(row.original.id)}>
                  Détail
                </button>
              ),
            }
          : col,
      ),
    [onOpen],
  );

  const table = useLegacyTable<ModelOffer>({
    data: models,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: true,
  });

  const pageCount = Math.max(1, table.getPageCount());
  const pageIndex = table.getState().pagination.pageIndex;
  const total = models.length;

  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-line bg-surface-2/60">
                {hg.headers.map((header) => {
                  const sortable = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <th key={header.id} className="whitespace-nowrap px-3 py-2">
                      {header.isPlaceholder ? null : sortable ? (
                        <button
                          type="button"
                          className="mono-label inline-flex items-center gap-1 hover:text-fg"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === 'asc' ? <CaretUp size={10} /> : sorted === 'desc' ? <CaretDown size={10} /> : null}
                        </button>
                      ) : (
                        <span className="mono-label">{flexRender(header.column.columnDef.header, header.getContext())}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                data-kbd-item
                className="border-b border-line/60 transition-colors hover:bg-surface-2/60 data-[kbd-active=true]:bg-surface-2"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {table.getRowModel().rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-[12.5px] text-muted">
                  Aucun modèle ne correspond aux filtres actifs.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-[11.5px] text-muted">
        <div className="flex items-center gap-2">
          <SquaresFour size={13} />
          <span className="tnum">
            {total === 0 ? 0 : pageIndex * pagination.pageSize + 1}–
            {Math.min(total, (pageIndex + 1) * pagination.pageSize)} sur {formatNumber(total)}
          </span>
          <select
            className="input w-auto py-1 text-[11.5px]"
            aria-label="Lignes par page"
            value={pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
          >
            {[25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} / page
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="btn px-2 py-1"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            aria-label="Page précédente"
          >
            <CaretLeft size={12} />
          </button>
          <span className="tnum px-1 font-mono text-[11px]">
            {pageIndex + 1} / {pageCount}
          </span>
          <button
            type="button"
            className="btn px-2 py-1"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            aria-label="Page suivante"
          >
            <CaretRight size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
