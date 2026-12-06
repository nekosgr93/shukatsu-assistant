'use client';

import {
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnSizingState,
  type ColumnVisibilityState,
  type SortingState,
} from '@tanstack/react-table';
import { useMemo, type ReactNode } from 'react';
import { COLUMN_IDS, PRIORITIES, TEXT_LIMITS, type ColumnId } from '@/lib/applications/constants';
import { formatDate, formatDay } from '@/lib/applications/format';
import type { ApplicationPatch } from '@/lib/applications/schemas';
import type { ApplicationRow, StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import { BadgeSelect, EditableText, isSafeUrl, type BadgeChoice } from './cells';

const col = ja.applications.columns;

const features = tableFeatures({
  columnVisibilityFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
});

const helper = createColumnHelper<typeof features, ApplicationRow>();

const DEFAULT_WIDTHS: Record<ColumnId, number> = {
  company: 200,
  jobTitle: 220,
  industry: 140,
  priority: 100,
  status: 170,
  updatedAt: 120,
  memo: 240,
  jobUrl: 220,
  appliedOn: 130,
  location: 140,
  salary: 120,
  channel: 140,
};

const PRIORITY_RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };
const PRIORITY_CHOICES: BadgeChoice[] = PRIORITIES.map((p) => ({ value: p.value, label: p.label, color: p.color }));

export type TableContext = {
  options: StatusOption[];
  timezone: string;
  readOnly: boolean;
  workspaceId: string;
  onPatch: (id: string, patch: ApplicationPatch) => void;
  onStatus: (id: string, statusOptionId: string) => void;
  onOpen: (id: string) => void;
};

function textColumn(id: 'jobTitle' | 'industry' | 'location' | 'salary' | 'channel' | 'memo', ctx: TableContext) {
  return helper.accessor(id, {
    id,
    header: col[id],
    size: DEFAULT_WIDTHS[id],
    cell: (info) => (
      <EditableText
        label={col[id]}
        value={info.getValue()}
        readOnly={ctx.readOnly}
        multiline={id === 'memo'}
        maxLength={TEXT_LIMITS[id]}
        onCommit={(v) => ctx.onPatch(info.row.original.id, { [id]: v })}
      />
    ),
  });
}

function buildColumns(ctx: TableContext) {
  const optionOrder = new Map(ctx.options.map((o, i) => [o.id, i]));
  const statusChoices: BadgeChoice[] = ctx.options.map((o) => ({ value: o.id, label: o.label, color: o.color }));

  return helper.columns([
    helper.accessor('company', {
      id: 'company',
      header: col.company,
      size: DEFAULT_WIDTHS.company,
      cell: (info) => {
        const row = info.row.original;
        return (
          <div className="flex items-start gap-1.5">
            <a
              href={`?app=${row.id}`}
              onClick={(e) => {
                // 一般點擊在同頁開側欄；Ctrl/⌘ 點擊照常開新分頁
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                ctx.onOpen(row.id);
              }}
              className="mt-0.5 shrink-0 text-stone-400 hover:text-stone-700"
              aria-label={ja.applications.detail.open(row.company)}
            >
              📄
            </a>
            <div className="min-w-0 flex-1 font-semibold">
              <EditableText
                label={col.company}
                value={row.company}
                readOnly={ctx.readOnly}
                maxLength={TEXT_LIMITS.company}
                onCommit={(v) => ctx.onPatch(row.id, { company: v })}
              />
            </div>
          </div>
        );
      },
    }),
    helper.accessor('jobTitle', {
      id: 'jobTitle',
      header: col.jobTitle,
      size: DEFAULT_WIDTHS.jobTitle,
      cell: (info) => {
        const row = info.row.original;
        const display =
          row.jobTitle && isSafeUrl(row.jobUrl) ? (
            <a
              href={row.jobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-stone-400 underline-offset-2 hover:decoration-stone-800"
            >
              {row.jobTitle}
            </a>
          ) : undefined;
        return (
          <EditableText
            label={col.jobTitle}
            value={row.jobTitle}
            display={display}
            readOnly={ctx.readOnly}
            maxLength={TEXT_LIMITS.jobTitle}
            onCommit={(v) => ctx.onPatch(row.id, { jobTitle: v })}
          />
        );
      },
    }),
    textColumn('industry', ctx),
    helper.accessor('priority', {
      id: 'priority',
      header: col.priority,
      size: DEFAULT_WIDTHS.priority,
      sortFn: (a, b) => PRIORITY_RANK[a.original.priority] - PRIORITY_RANK[b.original.priority],
      cell: (info) => (
        <BadgeSelect
          label={col.priority}
          value={info.getValue()}
          choices={PRIORITY_CHOICES}
          readOnly={ctx.readOnly}
          onChange={(v) => ctx.onPatch(info.row.original.id, { priority: v as ApplicationRow['priority'] })}
        />
      ),
    }),
    helper.accessor('statusOptionId', {
      id: 'status',
      header: col.status,
      size: DEFAULT_WIDTHS.status,
      sortFn: (a, b) =>
        (optionOrder.get(a.original.statusOptionId) ?? 0) - (optionOrder.get(b.original.statusOptionId) ?? 0),
      cell: (info) => (
        <BadgeSelect
          label={col.status}
          value={info.getValue()}
          choices={statusChoices}
          readOnly={ctx.readOnly}
          onChange={(v) => ctx.onStatus(info.row.original.id, v)}
        />
      ),
    }),
    helper.accessor('updatedAt', {
      id: 'updatedAt',
      header: col.updatedAt,
      size: DEFAULT_WIDTHS.updatedAt,
      sortFn: (a, b) => (a.original.updatedAt < b.original.updatedAt ? -1 : a.original.updatedAt > b.original.updatedAt ? 1 : 0),
      cell: (info) => <span className="text-stone-600">{formatDate(info.getValue(), ctx.timezone)}</span>,
    }),
    textColumn('memo', ctx),
    helper.accessor('jobUrl', {
      id: 'jobUrl',
      header: col.jobUrl,
      size: DEFAULT_WIDTHS.jobUrl,
      cell: (info) => {
        const url = info.getValue();
        return (
          <EditableText
            label={col.jobUrl}
            type="url"
            value={url}
            maxLength={TEXT_LIMITS.jobUrl}
            readOnly={ctx.readOnly}
            display={
              isSafeUrl(url) ? (
                <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-blue-700 underline">
                  {url}
                </a>
              ) : undefined
            }
            onCommit={(v) => ctx.onPatch(info.row.original.id, { jobUrl: v })}
          />
        );
      },
    }),
    helper.accessor('appliedOn', {
      id: 'appliedOn',
      header: col.appliedOn,
      size: DEFAULT_WIDTHS.appliedOn,
      sortUndefined: 'last',
      cell: (info) => (
        <EditableText
          label={col.appliedOn}
          type="date"
          value={info.getValue() ?? ''}
          display={formatDay(info.getValue())}
          readOnly={ctx.readOnly}
          onCommit={(v) => ctx.onPatch(info.row.original.id, { appliedOn: v || null })}
        />
      ),
    }),
    textColumn('location', ctx),
    textColumn('salary', ctx),
    textColumn('channel', ctx),
  ]);
}

/** 應募表格：欄位顯示、欄寬調整、排序。篩選與搜尋在外面先做好（rows 已經是篩選後的結果）。 */
export function ApplicationsTable({
  rows,
  ctx,
  hidden,
  widths,
  onWidthsChange,
  sorting,
  onSortingChange,
  footer,
  selection,
}: {
  rows: ApplicationRow[];
  ctx: TableContext;
  hidden: ColumnId[];
  widths: Partial<Record<ColumnId, number>>;
  onWidthsChange: (w: Partial<Record<ColumnId, number>>) => void;
  sorting: SortingState;
  onSortingChange: (s: SortingState) => void;
  footer?: ReactNode;
  /** 勾選（封存時傳 null，不顯示勾選框） */
  selection: { ids: Set<string>; onToggle: (id: string) => void; onToggleAll: () => void } | null;
}) {
  // 欄位定義依賴選項與時區，這些變了才重建。
  const columns = useMemo(() => buildColumns(ctx), [ctx]);
  const columnVisibility = useMemo<ColumnVisibilityState>(
    () => Object.fromEntries(COLUMN_IDS.map((id) => [id, !hidden.includes(id)])),
    [hidden],
  );

  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: (r) => r.id,
    state: { columnVisibility, columnSizing: widths as ColumnSizingState, sorting },
    onColumnVisibilityChange: () => {},
    onColumnSizingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(widths as ColumnSizingState) : updater;
      // 存檔的範圍是 60〜1200 的整數
      onWidthsChange(
        Object.fromEntries(Object.entries(next).map(([k, w]) => [k, Math.min(1200, Math.max(60, Math.round(w)))])),
      );
    },
    onSortingChange: (updater) => onSortingChange(typeof updater === 'function' ? updater(sorting) : updater),
    columnResizeMode: 'onChange',
    defaultColumn: { minSize: 60, maxSize: 1200 },
    // 點欄位標題：升冪 → 降冪 → 不排序（phase_1.md 第 3 節）
    sortDescFirst: false,
    enableSortingRemoval: true,
    enableMultiSort: false,
  });

  const CHECK_WIDTH = 36;
  const visibleIds = rows.map((r) => r.id);
  const checkedCount = selection ? visibleIds.filter((id) => selection.ids.has(id)).length : 0;

  return (
    <div className="overflow-x-auto rounded-md border border-stone-200 bg-white">
      <table
        className="table-fixed border-collapse text-sm"
        style={{ width: table.getTotalSize() + (selection ? CHECK_WIDTH : 0) }}
      >
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-stone-200 bg-stone-50 text-left text-xs text-stone-500">
              {selection && (
                <th style={{ width: CHECK_WIDTH }} className="border-r border-stone-200 text-center">
                  <input
                    type="checkbox"
                    aria-label={ja.applications.batch.selectAll}
                    checked={visibleIds.length > 0 && checkedCount === visibleIds.length}
                    ref={(el) => {
                      if (el) el.indeterminate = checkedCount > 0 && checkedCount < visibleIds.length;
                    }}
                    onChange={selection.onToggleAll}
                  />
                </th>
              )}
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    style={{ width: header.getSize() }}
                    className="relative border-r border-stone-200 px-2 py-2 font-medium last:border-r-0"
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                  >
                    <button
                      type="button"
                      className="flex w-full items-center gap-1 text-left hover:text-stone-800"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      <table.FlexRender header={header} />
                      <span aria-hidden className="text-stone-400">
                        {sorted === 'asc' ? '↑' : sorted === 'desc' ? '↓' : ''}
                      </span>
                    </button>
                    <div
                      onMouseDown={header.getResizeHandler()}
                      onTouchStart={header.getResizeHandler()}
                      onDoubleClick={() => header.column.resetSize()}
                      className={`absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none hover:bg-stone-300 ${
                        header.column.getIsResizing() ? 'bg-stone-400' : ''
                      }`}
                      aria-hidden
                    />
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
              className={`border-b border-stone-200 align-top ${
                selection?.ids.has(row.id) ? 'bg-blue-50/60' : 'hover:bg-stone-50/60'
              }`}
            >
              {selection && (
                <td style={{ width: CHECK_WIDTH }} className="border-r border-stone-200 pt-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={ja.applications.batch.selectRow(row.original.company)}
                    checked={selection.ids.has(row.id)}
                    onChange={() => selection.onToggle(row.id)}
                  />
                </td>
              )}
              {row.getVisibleCells().map((cell) => (
                <td
                  key={cell.id}
                  style={{ width: cell.column.getSize() }}
                  className="overflow-hidden border-r border-stone-200 px-2 py-1.5 last:border-r-0"
                >
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
    </div>
  );
}
