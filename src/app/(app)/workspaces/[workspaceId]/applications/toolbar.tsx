'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { COLUMN_IDS, NO_SOURCE, PRIORITIES, type ColumnId } from '@/lib/applications/constants';
import { formatDay } from '@/lib/applications/format';
import type { ViewFilters } from '@/lib/applications/schemas';
import type { SourceOption, StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';

const t = ja.applications;
type Field = keyof typeof t.filterFields;
const FIELDS: Field[] = ['status', 'priority', 'industry', 'source', 'updatedAt'];

/** 點外面或按 Esc 會關閉的浮動面板。 */
function Popover({
  open,
  onClose,
  trigger,
  children,
  align = 'left',
}: {
  open: boolean;
  onClose: () => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: 'left' | 'right';
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);
  return (
    <div ref={ref} className="relative">
      {trigger}
      {open && (
        <div
          className={`absolute z-30 mt-1 w-64 rounded-md border border-stone-200 bg-white p-2 text-sm shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const cur = list ?? [];
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  return next.length ? next : undefined;
}

function Checks<T extends string>({
  items,
  selected,
  onToggle,
}: {
  items: { value: T; label: string }[];
  selected: T[] | undefined;
  onToggle: (v: T) => void;
}) {
  return (
    <ul className="max-h-64 overflow-auto">
      {items.map((it) => (
        <li key={it.value}>
          <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-stone-100">
            <input type="checkbox" checked={selected?.includes(it.value) ?? false} onChange={() => onToggle(it.value)} />
            <span className="truncate">{it.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** 一個欄位的條件編輯面板。 */
function FieldEditor({
  field,
  filters,
  onChange,
  options,
  sourceOptions,
  industries,
}: {
  field: Field;
  filters: ViewFilters;
  onChange: (f: ViewFilters) => void;
  options: StatusOption[];
  sourceOptions: SourceOption[];
  industries: string[];
}) {
  switch (field) {
    case 'status':
      return (
        <Checks
          items={options.map((o) => ({ value: o.id, label: o.label }))}
          selected={filters.statusOptionIds}
          onToggle={(v) => onChange({ ...filters, statusOptionIds: toggle(filters.statusOptionIds, v) })}
        />
      );
    case 'priority':
      return (
        <Checks
          items={PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
          selected={filters.priorities}
          onToggle={(v) => onChange({ ...filters, priorities: toggle(filters.priorities, v) })}
        />
      );
    case 'industry':
      return industries.length === 0 ? (
        <p className="px-2 py-1 text-stone-500">{t.noIndustries}</p>
      ) : (
        <Checks
          items={industries.map((i) => ({ value: i, label: i }))}
          selected={filters.industries}
          onToggle={(v) => onChange({ ...filters, industries: toggle(filters.industries, v) })}
        />
      );
    case 'source':
      return (
        <Checks
          items={[
            ...sourceOptions.map((o) => ({ value: o.id, label: o.label })),
            { value: NO_SOURCE, label: ja.sourceOptions.unset },
          ]}
          selected={filters.sourceOptionIds}
          onToggle={(v) => onChange({ ...filters, sourceOptionIds: toggle(filters.sourceOptionIds, v) })}
        />
      );
    case 'updatedAt':
      return (
        <div className="space-y-2 p-1">
          {(['updatedFrom', 'updatedTo'] as const).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <span className="w-10 text-stone-500">{k === 'updatedFrom' ? t.from : t.to}</span>
              <input
                type="date"
                value={filters[k] ?? ''}
                onChange={(e) => onChange({ ...filters, [k]: e.target.value || undefined })}
                className="flex-1 rounded border border-stone-300 px-2 py-1"
              />
            </label>
          ))}
        </div>
      );
  }
}

function isActive(field: Field, f: ViewFilters): boolean {
  switch (field) {
    case 'status':
      return Boolean(f.statusOptionIds?.length);
    case 'priority':
      return Boolean(f.priorities?.length);
    case 'industry':
      return Boolean(f.industries?.length);
    case 'source':
      return Boolean(f.sourceOptionIds?.length);
    case 'updatedAt':
      return Boolean(f.updatedFrom || f.updatedTo);
  }
}

function clearField(field: Field, f: ViewFilters): ViewFilters {
  const next = { ...f };
  if (field === 'status') delete next.statusOptionIds;
  if (field === 'priority') delete next.priorities;
  if (field === 'industry') delete next.industries;
  if (field === 'source') delete next.sourceOptionIds;
  if (field === 'updatedAt') {
    delete next.updatedFrom;
    delete next.updatedTo;
  }
  return next;
}

function summary(field: Field, f: ViewFilters, options: StatusOption[], sourceOptions: SourceOption[]): string {
  switch (field) {
    case 'status':
      return (f.statusOptionIds ?? []).map((id) => options.find((o) => o.id === id)?.label ?? '?').join(', ');
    case 'priority':
      return (f.priorities ?? []).map((p) => PRIORITIES.find((x) => x.value === p)?.label ?? p).join(', ');
    case 'industry':
      return (f.industries ?? []).join(', ');
    case 'source':
      return (f.sourceOptionIds ?? [])
        .map((id) => (id === NO_SOURCE ? ja.sourceOptions.unset : (sourceOptions.find((o) => o.id === id)?.label ?? '?')))
        .join(', ');
    case 'updatedAt':
      return `${formatDay(f.updatedFrom ?? null)} 〜 ${formatDay(f.updatedTo ?? null)}`;
  }
}

/** 篩選列：「＋ Filter」、啟用中的條件標籤、搜尋、欄位設定、Save／Reset、CSV 匯入、新增。 */
export function Toolbar({
  filters,
  onFiltersChange,
  search,
  onSearchChange,
  options,
  sourceOptions,
  industries,
  hidden,
  onHiddenChange,
  dirty,
  readOnly,
  saving,
  onSave,
  onReset,
  onImport,
  onAdd,
  count,
}: {
  filters: ViewFilters;
  onFiltersChange: (f: ViewFilters) => void;
  search: string;
  onSearchChange: (s: string) => void;
  options: StatusOption[];
  sourceOptions: SourceOption[];
  industries: string[];
  hidden: ColumnId[];
  onHiddenChange: (h: ColumnId[]) => void;
  dirty: boolean;
  readOnly: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
  onImport: () => void;
  onAdd: () => void;
  count: string;
}) {
  // 'pick' = 選欄位；Field = 編輯該欄位；null = 關閉
  const [panel, setPanel] = useState<'pick' | Field | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const closePanel = () => setPanel(null);
  const closeColumns = () => setColumnsOpen(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover
        open={panel !== null}
        onClose={closePanel}
        trigger={
          <Button type="button" variant="secondary" className="px-3 py-1.5" onClick={() => setPanel(panel ? null : 'pick')}>
            {t.addFilter}
          </Button>
        }
      >
        {panel === 'pick' ? (
          <ul>
            {FIELDS.map((f) => (
              <li key={f}>
                <button type="button" className="w-full rounded px-2 py-1.5 text-left hover:bg-stone-100" onClick={() => setPanel(f)}>
                  {t.filterFields[f]}
                </button>
              </li>
            ))}
          </ul>
        ) : panel ? (
          <div>
            <div className="mb-1 px-2 text-xs font-medium text-stone-500">{t.filterFields[panel]}</div>
            <FieldEditor field={panel} filters={filters} onChange={onFiltersChange} options={options} sourceOptions={sourceOptions} industries={industries} />
          </div>
        ) : null}
      </Popover>

      {FIELDS.filter((f) => isActive(f, filters)).map((f) => (
        <span key={f} className="inline-flex items-center rounded-full border border-stone-300 bg-stone-50 text-xs">
          <button type="button" className="py-1 pr-1 pl-3 hover:underline" onClick={() => setPanel(f)}>
            {t.filterFields[f]}: {summary(f, filters, options, sourceOptions)}
          </button>
          <button
            type="button"
            aria-label={t.removeFilter(t.filterFields[f])}
            className="rounded-full px-2 py-1 text-stone-500 hover:text-stone-900"
            onClick={() => onFiltersChange(clearField(f, filters))}
          >
            ×
          </button>
        </span>
      ))}
      {filters.minStage && (
        <span className="inline-flex items-center rounded-full border border-stone-300 bg-stone-50 text-xs">
          <span className="py-1 pr-1 pl-3">
            {t.minStageChip}: {t.minStageLabels[filters.minStage]}
          </span>
          <button
            type="button"
            aria-label={t.removeFilter(t.minStageChip)}
            className="rounded-full px-2 py-1 text-stone-500 hover:text-stone-900"
            onClick={() => onFiltersChange({ ...filters, minStage: undefined })}
          >
            ×
          </button>
        </span>
      )}

      <span className="text-xs text-stone-500 tabular-nums">{count}</span>

      <div className="ml-auto flex items-center gap-2">
        <input
          type="search"
          aria-label={t.search}
          placeholder={t.searchPlaceholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-56 rounded-md border border-stone-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-300"
        />
        <Popover
          open={columnsOpen}
          onClose={closeColumns}
          align="right"
          trigger={
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1.5"
              aria-label={t.columnSettings}
              onClick={() => setColumnsOpen((o) => !o)}
            >
              ⚙
            </Button>
          }
        >
          <div className="mb-1 px-2 text-xs font-medium text-stone-500">{t.columnSettings}</div>
          <ul>
            {COLUMN_IDS.map((id) => (
              <li key={id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-stone-100">
                  <input
                    type="checkbox"
                    // 会社欄永遠顯示（否則無法辨識是哪一列）
                    disabled={id === 'company'}
                    checked={!hidden.includes(id)}
                    onChange={() => onHiddenChange(hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id])}
                  />
                  {t.columns[id]}
                </label>
              </li>
            ))}
          </ul>
        </Popover>
        {!readOnly && (
          <Button type="button" variant="secondary" className="px-3 py-1.5" onClick={onImport}>
            {ja.csvImport.open}
          </Button>
        )}
        <Button type="button" variant="secondary" className="px-3 py-1.5" disabled={!dirty} onClick={onReset}>
          {t.resetView}
        </Button>
        {!readOnly && (
          <Button type="button" className="px-3 py-1.5" disabled={!dirty || saving} onClick={onSave}>
            {t.saveView}
          </Button>
        )}
        {!readOnly && (
          <Button type="button" className="px-3 py-1.5" onClick={onAdd}>
            {t.addNew}
          </Button>
        )}
      </div>
    </div>
  );
}
