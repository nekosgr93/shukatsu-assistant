'use client';

import { Select } from '@/components/ui';
import { PRIORITIES, STAGES, type Priority } from '@/lib/applications/constants';
import type { StatusOption } from '@/lib/applications/types';
import type {
  ColumnMapping, CsvTable, ImportTarget, NewOptionDraft, PriorityMap, Stage, StatusMap, ValueCount,
} from '@/lib/csv-import/types';
import { ja } from '@/messages/ja';

const t = ja.csvImport;
const TARGETS = Object.keys(t.targets) as ImportTarget[];
export const NEW = '__new__';
export const DEFAULT_STAGE: Stage = 1;

/** 該欄前兩個非空值，給使用者判斷這欄是什麼。 */
function examples(table: CsvTable, column: number): string[] {
  const out: string[] = [];
  for (const row of table.rows) {
    const v = (row[column] ?? '').trim();
    if (v !== '') out.push(v.length > 30 ? `${v.slice(0, 30)}…` : v);
    if (out.length === 2) break;
  }
  return out;
}

function StageSelect({ value, onChange }: { value: Stage; onChange: (s: Stage) => void }) {
  return (
    <Select aria-label={t.stage} className="w-auto py-1" value={value} onChange={(e) => onChange(Number(e.target.value) as Stage)}>
      {STAGES.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </Select>
  );
}

/** 步驟 2 左邊：每個 CSV 標題選一個對應的欄位。 */
export function ColumnMappingPanel({
  table,
  columns,
  onChange,
}: {
  table: CsvTable;
  columns: ColumnMapping;
  onChange: (index: number, target: ImportTarget) => void;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t.columnsHeading}</h3>
      <ul className="space-y-2">
        {table.headers.map((header, i) => {
          const sample = examples(table, i);
          return (
            <li key={i} className="grid grid-cols-[1fr_9rem] items-center gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{header || t.emptyValue}</div>
                {sample.length > 0 && <div className="truncate text-xs text-stone-500">{t.examples(sample)}</div>}
              </div>
              <Select
                aria-label={header}
                className="py-1"
                value={columns[i]}
                onChange={(e) => onChange(i, e.target.value as ImportTarget)}
              >
                {TARGETS.map((target) => (
                  <option key={target} value={target}>
                    {t.targets[target]}
                  </option>
                ))}
              </Select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 步驟 2 右邊：進捗的每個值對到現有選項或新選項。 */
export function StatusValuePanel({
  values,
  options,
  statusMap,
  drafts,
  onChoose,
  onDraft,
  onStage,
}: {
  values: ValueCount[];
  options: StatusOption[];
  statusMap: StatusMap;
  drafts: NewOptionDraft[];
  onChoose: (value: string, selection: string) => void;
  onDraft: (key: string, patch: Partial<NewOptionDraft>) => void;
  onStage: (value: string, stage: Stage) => void;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t.statusHeading}</h3>
      <ul className="space-y-3">
        {values.map(({ value, count }) => {
          const choice = statusMap[value];
          const draft = choice?.kind === 'new' ? drafts.find((d) => d.key === choice.key) : undefined;
          const option = choice?.kind === 'existing' ? options.find((o) => o.id === choice.optionId) : undefined;
          return (
            <li key={value} className="space-y-1">
              <div className="grid grid-cols-[1fr_10rem] items-center gap-2">
                <span className="min-w-0 truncate text-sm">
                  {value || t.emptyValue} <span className="text-xs text-stone-500">{t.valueCount(count)}</span>
                </span>
                <Select
                  aria-label={value || t.emptyValue}
                  className="py-1"
                  value={choice ? (choice.kind === 'new' ? NEW : choice.optionId) : ''}
                  onChange={(e) => onChoose(value, e.target.value)}
                >
                  {!choice && <option value="">{t.pick}</option>}
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                  <option value={NEW}>{t.addAsNew}</option>
                </Select>
              </div>
              {draft && (
                <div className="flex items-center gap-2 pl-4">
                  <input
                    aria-label={t.newLabel}
                    value={draft.label}
                    onChange={(e) => onDraft(draft.key, { label: e.target.value })}
                    className="min-w-0 flex-1 rounded-md border border-stone-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-stone-300"
                  />
                  <StageSelect value={draft.stage} onChange={(stage) => onDraft(draft.key, { stage })} />
                </div>
              )}
              {choice?.kind === 'existing' && option?.stage === null && (
                <div className="flex items-center gap-2 pl-4">
                  <span className="text-xs text-stone-500">{t.stage}</span>
                  <StageSelect value={choice.stage} onChange={(stage) => onStage(value, stage)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 步驟 2 右邊：順位的每個值對到高／普通／低。 */
export function PriorityValuePanel({
  values,
  priorityMap,
  onChange,
}: {
  values: ValueCount[];
  priorityMap: PriorityMap;
  onChange: (value: string, priority: Priority | null) => void;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t.priorityHeading}</h3>
      <ul className="space-y-2">
        {values.map(({ value, count }) => (
          <li key={value} className="grid grid-cols-[1fr_10rem] items-center gap-2">
            <span className="min-w-0 truncate text-sm">
              {value || t.emptyValue} <span className="text-xs text-stone-500">{t.valueCount(count)}</span>
            </span>
            <Select
              aria-label={value || t.emptyValue}
              className="py-1"
              value={priorityMap[value] ?? ''}
              onChange={(e) => onChange(value, (e.target.value || null) as Priority | null)}
            >
              {!priorityMap[value] && <option value="">{t.pick}</option>}
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
    </section>
  );
}
