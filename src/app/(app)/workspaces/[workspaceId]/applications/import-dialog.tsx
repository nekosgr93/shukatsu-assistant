'use client';

import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/badge';
import { Button, Notice } from '@/components/ui';
import { PRIORITIES, type Priority } from '@/lib/applications/constants';
import type { ApplicationRow, StatusOption } from '@/lib/applications/types';
import { autoMapColumns, mappingProblems } from '@/lib/csv-import/columns';
import { buildImport, payloadTooLarge } from '@/lib/csv-import/build';
import { importApplications } from '@/lib/csv-import/actions';
import { MAX_FILE_BYTES, PREVIEW_ROWS } from '@/lib/csv-import/constants';
import { decodeCsv, readCsv } from '@/lib/csv-import/read';
import type {
  ColumnMapping, CsvTable, ImportTarget, NewOptionDraft, PriorityMap, Stage, StatusMap,
} from '@/lib/csv-import/types';
import { autoMapPriority, autoMapStatus, distinctValues, newOptionProblems } from '@/lib/csv-import/values';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';
import {
  ColumnMappingPanel, DEFAULT_STAGE, NEW, PriorityValuePanel, StatusValuePanel,
} from './import-mapping-step';

const t = ja.csvImport;
const col = ja.applications.columns;

type Step = 1 | 2 | 3;

/** CSV 匯入對話框：選檔 → 欄位與值的對應 → 預覽與確認。解析與對應都在瀏覽器端，只送整理好的資料。 */
export function ImportDialog({
  workspaceId,
  options,
  existing,
  onClose,
  onImported,
}: {
  workspaceId: string;
  options: StatusOption[];
  existing: ApplicationRow[];
  onClose: () => void;
  onImported: (rows: ApplicationRow[]) => void;
}) {
  const [step, setStep] = useState<Step>(1);
  const [fileError, setFileError] = useState<string | null>(null);
  const [table, setTable] = useState<CsvTable | null>(null);
  const [columns, setColumns] = useState<ColumnMapping>([]);
  const [statusMap, setStatusMap] = useState<StatusMap>({});
  const [priorityMap, setPriorityMap] = useState<PriorityMap>({});
  const [drafts, setDrafts] = useState<NewOptionDraft[]>([]);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      // 展開中的下拉選單、輸入框先處理自己的 Esc
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, busy]);

  const statusCol = columns.indexOf('status');
  const priorityCol = columns.indexOf('priority');
  const statusValues = useMemo(() => (table && statusCol >= 0 ? distinctValues(table, statusCol) : []), [table, statusCol]);
  const priorityValues = useMemo(
    () => (table && priorityCol >= 0 ? distinctValues(table, priorityCol) : []),
    [table, priorityCol],
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(t.fileTooLarge);
      return;
    }
    let read: ReturnType<typeof readCsv>;
    try {
      read = readCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
    } catch {
      setFileError(t.unreadable);
      return;
    }
    if (!read.ok) {
      setFileError(read.error);
      return;
    }
    const mapping = autoMapColumns(read.table.headers);
    setTable(read.table);
    setColumns(mapping);
    seedStatus(read.table, mapping.indexOf('status'));
    seedPriority(read.table, mapping.indexOf('priority'));
    setStep(2);
  };

  // 對應的欄位換了，值的對應要重新帶入初始值
  const seedStatus = (tbl: CsvTable, index: number) => {
    setStatusMap(index >= 0 ? autoMapStatus(distinctValues(tbl, index), options) : {});
    setDrafts([]);
  };
  const seedPriority = (tbl: CsvTable, index: number) => {
    setPriorityMap(index >= 0 ? autoMapPriority(distinctValues(tbl, index)) : {});
  };

  const onColumn = (index: number, target: ImportTarget) => {
    if (!table) return;
    const next = columns.map((c, i) => (i === index ? target : c));
    setColumns(next);
    if (next.indexOf('status') !== statusCol) seedStatus(table, next.indexOf('status'));
    if (next.indexOf('priority') !== priorityCol) seedPriority(table, next.indexOf('priority'));
  };

  const onChooseStatus = (value: string, selection: string) => {
    const prev = statusMap[value];
    // 離開「新增」時移除對應的草稿
    if (prev?.kind === 'new' && selection !== NEW) setDrafts((d) => d.filter((x) => x.key !== prev.key));
    if (selection === NEW) {
      if (prev?.kind === 'new') return;
      const key = `new-${statusValues.findIndex((v) => v.value === value)}`;
      setDrafts((d) => [...d, { key, label: value, stage: DEFAULT_STAGE, color: 'gray' }]);
      setStatusMap((m) => ({ ...m, [value]: { kind: 'new', key } }));
    } else {
      setStatusMap((m) => ({ ...m, [value]: { kind: 'existing', optionId: selection, stage: DEFAULT_STAGE } }));
    }
  };
  const onDraft = (key: string, patch: Partial<NewOptionDraft>) =>
    setDrafts((d) => d.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const onExistingStage = (value: string, stage: Stage) =>
    setStatusMap((m) => {
      const c = m[value];
      return c?.kind === 'existing' ? { ...m, [value]: { ...c, stage } } : m;
    });
  const onPriority = (value: string, priority: Priority | null) => setPriorityMap((m) => ({ ...m, [value]: priority }));

  const problems = useMemo(() => {
    const list = [...mappingProblems(columns), ...newOptionProblems(drafts, options)];
    if (statusValues.some((v) => !statusMap[v.value])) list.push(t.unmappedStatus);
    if (priorityValues.some((v) => !priorityMap[v.value])) list.push(t.unmappedPriority);
    return list;
  }, [columns, drafts, options, statusValues, statusMap, priorityValues, priorityMap]);

  // 只在第 3 步計算（欄位對應有問題時 buildImport 會丟錯）
  const result = useMemo(
    () =>
      step === 3 && table
        ? buildImport({ table, columns, statusMap, priorityMap, newOptions: drafts, options, existing, includeDuplicates })
        : null,
    [step, table, columns, statusMap, priorityMap, drafts, options, existing, includeDuplicates],
  );
  const tooLarge = result ? payloadTooLarge(result.payload) : false;

  const confirm = async () => {
    if (!result) return;
    setBusy(true);
    setError(null);
    const res = await safeCall(() => importApplications(workspaceId, result.payload));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onImported('rows' in res && res.rows ? res.rows : []);
    onClose();
  };

  const optionOf = (s: { optionId: string } | { newKey: string }) =>
    'optionId' in s ? options.find((o) => o.id === s.optionId) : drafts.find((d) => d.key === s.newKey);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-900/30" aria-hidden onClick={busy ? undefined : onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.dialogTitle}
        className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-stone-200 px-5 py-3">
          <h2 className="text-lg font-semibold">{t.dialogTitle}</h2>
          <span className="text-sm text-stone-500">
            {step} / 3　{t.steps[step - 1]}
          </span>
          <button
            type="button"
            aria-label={t.close}
            disabled={busy}
            className="ml-auto rounded px-2 py-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-stone-600">{t.chooseFile}</p>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label={t.steps[0]}
                className="block text-sm"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {fileError && <Notice tone="error">{fileError}</Notice>}
            </div>
          )}

          {step === 2 && table && (
            <>
              <div className="grid gap-6 md:grid-cols-2">
                <ColumnMappingPanel table={table} columns={columns} onChange={onColumn} />
                <div className="space-y-6">
                  {statusCol >= 0 && (
                    <StatusValuePanel
                      values={statusValues}
                      options={options}
                      statusMap={statusMap}
                      drafts={drafts}
                      onChoose={onChooseStatus}
                      onDraft={onDraft}
                      onStage={onExistingStage}
                    />
                  )}
                  {priorityCol >= 0 && (
                    <PriorityValuePanel values={priorityValues} priorityMap={priorityMap} onChange={onPriority} />
                  )}
                </div>
              </div>
              {problems.length > 0 && (
                <ul className="list-disc space-y-0.5 rounded-md bg-red-50 py-2 pr-3 pl-7 text-sm text-red-800">
                  {problems.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {step === 3 && result && (
            <>
              <div className="flex flex-wrap items-center gap-4">
                <p className="text-sm font-medium">{t.summary(result.added, result.duplicates, result.errors.length)}</p>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={includeDuplicates} onChange={(e) => setIncludeDuplicates(e.target.checked)} />
                  {t.includeDuplicates}
                </label>
              </div>
              {tooLarge && <Notice tone="error">{t.payloadTooLarge}</Notice>}
              {error && <Notice tone="error">{error}</Notice>}

              {result.errors.length > 0 && (
                <section className="space-y-1">
                  <h3 className="text-sm font-semibold">{t.errorsHeading}</h3>
                  <ul className="max-h-32 space-y-0.5 overflow-y-auto rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                    {result.errors.map((e) => (
                      <li key={e.line}>
                        {t.errorRow(e.line)}：{e.message}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {result.preview.length > 0 && (
                <section className="space-y-1">
                  <h3 className="text-sm font-semibold">{t.previewHeading(PREVIEW_ROWS)}</h3>
                  <div className="overflow-x-auto rounded-md border border-stone-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-stone-50 text-xs text-stone-500">
                        <tr>
                          {[col.company, col.jobTitle, col.jobUrl, col.status, col.priority, col.updatedAt].map((h) => (
                            <th key={h} className="px-3 py-1.5 font-medium whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {result.preview.map((r, i) => {
                          const o = optionOf(r.status);
                          const p = PRIORITIES.find((x) => x.value === r.priority);
                          return (
                            <tr key={i}>
                              <td className="px-3 py-1.5">{r.company}</td>
                              <td className="px-3 py-1.5">{r.jobTitle}</td>
                              <td className="max-w-48 truncate px-3 py-1.5">{r.jobUrl}</td>
                              <td className="px-3 py-1.5">{o && <Badge color={o.color}>{o.label}</Badge>}</td>
                              <td className="px-3 py-1.5">{p && <Badge color={p.color}>{p.label}</Badge>}</td>
                              <td className="px-3 py-1.5 whitespace-nowrap">{r.updatedOn ?? ''}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {step > 1 && (
          <div className="flex justify-end gap-2 border-t border-stone-200 px-5 py-3">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setError(null);
                setStep((s) => (s - 1) as Step);
              }}
            >
              {t.back}
            </Button>
            {step === 2 ? (
              <Button type="button" disabled={problems.length > 0} onClick={() => setStep(3)}>
                {t.next}
              </Button>
            ) : (
              <Button type="button" disabled={busy || !result || result.added === 0 || tooLarge} onClick={confirm}>
                {busy ? t.importing : t.confirm}
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
