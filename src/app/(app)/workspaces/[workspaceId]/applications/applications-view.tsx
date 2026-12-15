'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Notice } from '@/components/ui';
import {
  changeStatus,
  createApplication,
  deleteApplications,
  setPriority,
  updateApplication,
  type RowResult,
  type RowsResult,
} from '@/lib/applications/actions';
import type { ColumnId, Priority } from '@/lib/applications/constants';
import type { ApplicationPatch, ViewState } from '@/lib/applications/schemas';
import { computeStats, filterRows, viewKey } from '@/lib/applications/view';
import { saveView } from '@/lib/applications/view-actions';
import { safeCall } from '@/lib/safe-call';
import type { ApplicationRow, SourceOption, StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import { ApplicationsTable, type TableContext } from './applications-table';
import { BatchBar } from './batch-bar';
import { DetailPanel } from './detail-panel';
import { ImportDialog } from './import-dialog';
import { StatsCards } from './stats-cards';
import { Toolbar } from './toolbar';

const t = ja.applications;

/**
 * 應募一覽的 client 端狀態：資料、檢視（篩選、排序、欄位）、選取、側欄。
 * 編輯一律樂觀更新：先改畫面再呼叫 server action；成功用回傳的資料取代，失敗還原成最後一次確認的值。
 */
export function ApplicationsView({
  workspaceId,
  readOnly,
  options,
  sourceOptions,
  initialRows,
  initialView,
  timezone,
}: {
  workspaceId: string;
  readOnly: boolean;
  options: StatusOption[];
  sourceOptions: SourceOption[];
  initialRows: ApplicationRow[];
  initialView: ViewState;
  timezone: string;
}) {
  const [rows, setRows] = useState(initialRows);
  const [view, setView] = useState(initialView);
  // 上次儲存的檢視（Reset 回到這裡；與目前不同時 Save 才能按）
  const [savedView, setSavedView] = useState(initialView);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const router = useRouter();

  // server 確認過的最新資料，與每列進行中的請求序號（只有最後一個請求的結果會套用到畫面）。
  const confirmed = useRef(new Map(initialRows.map((r) => [r.id, r])));
  const seq = useRef(new Map<string, number>());

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** 以 server 回傳的資料取代對應的列（新的列會加到最後）。 */
  const applyRows = useCallback((next: ApplicationRow[]) => {
    for (const r of next) confirmed.current.set(r.id, r);
    setRows((prev) => {
      const byId = new Map(next.map((r) => [r.id, r]));
      const merged = prev.map((r) => byId.get(r.id) ?? r);
      const known = new Set(prev.map((r) => r.id));
      return [...merged, ...next.filter((r) => !known.has(r.id))];
    });
  }, []);

  const closeImport = useCallback(() => setImporting(false), []);
  const onImported = (imported: ApplicationRow[]) => {
    applyRows(imported);
    setNotice(ja.csvImport.imported(imported.length));
    // 匯入可能新增了進捗選項；重新取得 server 資料讓 options 更新
    router.refresh();
  };

  const mutate = useCallback(
    async (ids: string[], optimistic: (r: ApplicationRow) => ApplicationRow, call: () => Promise<RowResult | RowsResult>) => {
      const mine = new Map(ids.map((id) => [id, (seq.current.get(id) ?? 0) + 1]));
      for (const [id, n] of mine) seq.current.set(id, n);
      const isLatest = (id: string) => seq.current.get(id) === mine.get(id);

      setRows((prev) => prev.map((r) => (mine.has(r.id) ? optimistic(r) : r)));
      const res = await safeCall(call);

      if (res.ok) {
        const returned = 'rows' in res && res.rows ? res.rows : 'row' in res && res.row ? [res.row] : [];
        for (const r of returned) confirmed.current.set(r.id, r);
        const latest = returned.filter((r) => isLatest(r.id));
        setRows((prev) => prev.map((r) => latest.find((x) => x.id === r.id) ?? r));
      } else {
        setError(res.error);
        setRows((prev) => prev.map((r) => (mine.has(r.id) && isLatest(r.id) ? (confirmed.current.get(r.id) ?? r) : r)));
      }
      return res.ok;
    },
    [],
  );

  const onPatch = useCallback(
    (id: string, patch: ApplicationPatch) => {
      void mutate([id], (r) => ({ ...r, ...patch }), () => updateApplication(workspaceId, id, patch));
    },
    [mutate, workspaceId],
  );

  const optionById = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  const onStatus = useCallback(
    (id: string, statusOptionId: string) => {
      const next = optionById.get(statusOptionId);
      void mutate(
        [id],
        (r) => ({ ...r, statusOptionId, stage: next?.stage ?? r.stage }),
        () => changeStatus(workspaceId, [id], statusOptionId),
      );
    },
    [mutate, optionById, workspaceId],
  );

  const stats = useMemo(() => computeStats(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, view.filters, search, timezone), [rows, view.filters, search, timezone]);
  const industries = useMemo(
    () => [...new Set(rows.map((r) => r.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ja')),
    [rows],
  );
  const dirty = viewKey(view) !== viewKey(savedView);

  // 批次操作的對象：勾選中、而且目前看得到的列（被篩選掉的不會被誤操作）
  const targetIds = useMemo(() => shown.filter((r) => selected.has(r.id)).map((r) => r.id), [shown, selected]);

  const runBatch = async (fn: () => Promise<boolean>) => {
    setBatchBusy(true);
    try {
      if (await fn()) setSelected(new Set());
    } finally {
      setBatchBusy(false);
    }
  };

  const onBatchStatus = (optionId: string) => {
    const next = optionById.get(optionId);
    const ids = targetIds;
    return runBatch(() =>
      mutate(ids, (r) => ({ ...r, statusOptionId: optionId, stage: next?.stage ?? r.stage }), () =>
        changeStatus(workspaceId, ids, optionId),
      ),
    );
  };

  const onBatchPriority = (priority: Priority) => {
    const ids = targetIds;
    return runBatch(() => mutate(ids, (r) => ({ ...r, priority }), () => setPriority(workspaceId, ids, priority)));
  };

  const onBatchDelete = () => {
    const ids = new Set(targetIds);
    return runBatch(async () => {
      const res = await safeCall(() => deleteApplications(workspaceId, [...ids]));
      if (!res.ok) {
        setError(res.error);
        return false;
      }
      for (const id of ids) confirmed.current.delete(id);
      setRows((prev) => prev.filter((r) => !ids.has(r.id)));
      return true;
    });
  };

  const onSave = () =>
    startSaving(async () => {
      const res = await safeCall(() => saveView(workspaceId, view));
      if (res.ok) {
        setSavedView(view);
        setNotice(t.viewSaved);
      } else setError(res.error);
    });

  // 詳細側欄：網址的 ?app=<id>。用 history.replaceState 切換，不重新向 server 取資料。
  const searchParams = useSearchParams();
  const openId = searchParams.get('app');
  const openRow = openId ? rows.find((r) => r.id === openId) : undefined;
  const setOpenId = useCallback((id: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set('app', id);
    else params.delete('app');
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
  }, []);
  // 不存在的 id（已刪除、別人的）：不開側欄並移除參數
  useEffect(() => {
    if (openId && !openRow) setOpenId(null);
  }, [openId, openRow, setOpenId]);
  const closePanel = useCallback(() => setOpenId(null), [setOpenId]);

  const deleteOne = async (id: string) => {
    const res = await safeCall(() => deleteApplications(workspaceId, [id]));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    confirmed.current.delete(id);
    setRows((prev) => prev.filter((r) => r.id !== id));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setOpenId(null);
    return true;
  };

  const ctx = useMemo<TableContext>(
    () => ({ options, sourceOptions, timezone, readOnly, workspaceId, onPatch, onStatus, onOpen: setOpenId }),
    [options, sourceOptions, timezone, readOnly, workspaceId, onPatch, onStatus, setOpenId],
  );

  return (
    <div className="space-y-4">
      <StatsCards
        stats={stats}
        minStage={view.filters.minStage}
        onSelect={(minStage) => setView((v) => ({ ...v, filters: { ...v.filters, minStage } }))}
      />

      <Toolbar
        filters={view.filters}
        onFiltersChange={(filters) => setView((v) => ({ ...v, filters }))}
        search={search}
        onSearchChange={setSearch}
        options={options}
        sourceOptions={sourceOptions}
        industries={industries}
        hidden={view.columns.hidden}
        onHiddenChange={(hidden) => setView((v) => ({ ...v, columns: { ...v.columns, hidden } }))}
        dirty={dirty}
        readOnly={readOnly}
        saving={saving}
        onSave={onSave}
        onReset={() => setView(savedView)}
        onImport={() => setImporting(true)}
        count={t.count(shown.length, rows.length)}
      />

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <Notice tone="error">{error}</Notice>
          </div>
          <button type="button" className="px-2 py-2 text-sm text-stone-500" onClick={() => setError(null)}>
            {t.dismiss}
          </button>
        </div>
      )}

      {!readOnly && targetIds.length > 0 && (
        <BatchBar
          count={targetIds.length}
          options={options}
          busy={batchBusy}
          onStatus={onBatchStatus}
          onPriority={onBatchPriority}
          onDelete={onBatchDelete}
          onClear={() => setSelected(new Set())}
        />
      )}

      <ApplicationsTable
        rows={shown}
        selection={
          readOnly
            ? null
            : {
                ids: selected,
                onToggle: (id) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  }),
                onToggleAll: () =>
                  setSelected((prev) =>
                    shown.every((r) => prev.has(r.id)) ? new Set() : new Set(shown.map((r) => r.id)),
                  ),
              }
        }
        ctx={ctx}
        hidden={view.columns.hidden}
        widths={view.columns.widths}
        onWidthsChange={(widths) => setView((v) => ({ ...v, columns: { ...v.columns, widths } }))}
        sorting={view.sort}
        onSortingChange={(sort) => setView((v) => ({ ...v, sort: sort as { id: ColumnId; desc: boolean }[] }))}
        footer={
          readOnly ? null : (
            <NewRow
              onCreate={async (company) => {
                const res = await safeCall(() => createApplication(workspaceId, { company }));
                if (res.ok && 'row' in res && res.row) applyRows([res.row]);
                else if (!res.ok) setError(res.error);
                return res.ok;
              }}
            />
          )
        }
      />
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500">{t.empty}</p>
      ) : (
        shown.length === 0 && <p className="text-sm text-stone-500">{t.noMatches}</p>
      )}

      {importing && (
        <ImportDialog
          workspaceId={workspaceId}
          options={options}
          existing={rows}
          onClose={closeImport}
          onImported={onImported}
        />
      )}

      {openRow && <DetailPanel key={openRow.id} row={openRow} ctx={ctx} onClose={closePanel} onDelete={() => deleteOne(openRow.id)} />}
    </div>
  );
}

/** 列表最下方的「＋ 新規」：輸入会社名後 Enter 新增，空白就取消。 */
function NewRow({ onCreate }: { onCreate: (company: string) => Promise<boolean> }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  if (!adding) {
    return (
      <button
        type="button"
        className="w-full px-3 py-2 text-left text-sm text-stone-500 hover:bg-stone-50 hover:text-stone-800"
        onClick={() => setAdding(true)}
      >
        {t.addNew}
      </button>
    );
  }

  return (
    <form
      className="px-2 py-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        const company = value.trim();
        if (!company) {
          setAdding(false);
          return;
        }
        setBusy(true);
        const ok = await onCreate(company);
        setBusy(false);
        if (ok) setValue('');
      }}
    >
      <input
        autoFocus
        aria-label={ja.applications.columns.company}
        placeholder={t.newCompanyPlaceholder}
        value={value}
        disabled={busy}
        maxLength={200}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => !value.trim() && setAdding(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setValue('');
            setAdding(false);
          }
        }}
        className="block w-72 rounded border border-stone-400 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-stone-300"
      />
    </form>
  );
}
