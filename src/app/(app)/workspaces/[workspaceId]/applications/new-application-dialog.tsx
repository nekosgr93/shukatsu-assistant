'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Field, Input, Notice, Textarea } from '@/components/ui';
import { createApplication } from '@/lib/applications/actions';
import { PRIORITIES, TEXT_LIMITS, type Priority } from '@/lib/applications/constants';
import type { CreateApplicationInput } from '@/lib/applications/schemas';
import type { ApplicationRow, SourceOption, StatusOption } from '@/lib/applications/types';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';
import { BadgeSelect, SourceSelect } from './cells';

const t = ja.applications;
const col = t.columns;
const d = t.newDialog;

type TextField = 'company' | 'jobTitle' | 'industry' | 'jobUrl' | 'location' | 'salary' | 'memo';
type Values = Record<TextField, string> & {
  statusOptionId: string;
  priority: Priority;
  appliedOn: string;
  sourceOptionId: string | null;
};

/** 標籤＋彩色選單。BadgeSelect 是按鈕，不能包在 <label> 裡（點標籤會觸發它）。 */
function BadgeField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="block text-sm font-medium text-stone-700">{label}</span>
      <div className="flex min-h-9 items-center">{children}</div>
    </div>
  );
}

/**
 * 新增應募的 popup：一次填好会社和其他欄位，按「追加」才送出。
 * 進捗預設為第一個選項（options 依 sort_order 排序）。失敗時不關閉，保留已填的內容。
 */
export function NewApplicationDialog({
  workspaceId,
  options,
  sourceOptions,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  options: StatusOption[];
  sourceOptions: SourceOption[];
  onClose: () => void;
  onCreated: (row: ApplicationRow) => void;
}) {
  const [values, setValues] = useState<Values>(() => ({
    company: '',
    jobTitle: '',
    industry: '',
    jobUrl: '',
    location: '',
    salary: '',
    memo: '',
    statusOptionId: options[0]?.id ?? '',
    priority: 'normal',
    appliedOn: '',
    sourceOptionId: null,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));

  useEffect(() => {
    if (busy) return;
    // 選單（BadgeSelect）開著時，Esc 只關選單：選單也在 document 上聽 Esc，事件處理時它還在 DOM 裡。
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="listbox"]')) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const canSubmit = values.company.trim() !== '' && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const input: CreateApplicationInput = {
      ...values,
      statusOptionId: values.statusOptionId || undefined,
      appliedOn: values.appliedOn || null,
    };
    const res = await safeCall(() => createApplication(workspaceId, input));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (res.row) onCreated(res.row);
  };

  const text = (id: TextField, type: 'text' | 'url' = 'text') => (
    <Field label={col[id]}>
      <Input type={type} value={values[id]} maxLength={TEXT_LIMITS[id]} onChange={(e) => set({ [id]: e.target.value })} />
    </Field>
  );

  return (
    <>
      {/* 點外面不關閉：避免誤點丟掉輸入中的內容（同行程表單）。 */}
      <div className="fixed inset-0 z-40 bg-stone-900/30" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={d.title}
        className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-center border-b border-stone-200 px-5 py-3">
          <h2 className="text-lg font-semibold">{d.title}</h2>
          <button
            type="button"
            aria-label={d.close}
            disabled={busy}
            className="ml-auto rounded px-2 py-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <Field label={col.company}>
            <Input
              autoFocus
              required
              value={values.company}
              maxLength={TEXT_LIMITS.company}
              onChange={(e) => set({ company: e.target.value })}
            />
          </Field>
          {text('jobTitle')}
          <div className="grid grid-cols-2 gap-4">
            <BadgeField label={col.status}>
              <BadgeSelect
                label={col.status}
                value={values.statusOptionId}
                choices={options.map((o) => ({ value: o.id, label: o.label, color: o.color }))}
                onChange={(statusOptionId) => set({ statusOptionId })}
              />
            </BadgeField>
            <BadgeField label={col.priority}>
              <BadgeSelect
                label={col.priority}
                value={values.priority}
                choices={PRIORITIES.map((p) => ({ value: p.value, label: p.label, color: p.color }))}
                onChange={(priority) => set({ priority: priority as Priority })}
              />
            </BadgeField>
          </div>
          {text('industry')}
          {text('jobUrl', 'url')}
          <div className="grid grid-cols-2 gap-4">
            <Field label={col.appliedOn}>
              <Input type="date" value={values.appliedOn} onChange={(e) => set({ appliedOn: e.target.value })} />
            </Field>
            <BadgeField label={col.source}>
              <SourceSelect
                label={col.source}
                value={values.sourceOptionId}
                options={sourceOptions}
                onChange={(sourceOptionId) => set({ sourceOptionId })}
              />
            </BadgeField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {text('location')}
            {text('salary')}
          </div>
          <Field label={col.memo}>
            <Textarea value={values.memo} maxLength={TEXT_LIMITS.memo} onChange={(e) => set({ memo: e.target.value })} />
          </Field>
          {/* 表單會捲動：錯誤放在按鈕旁邊，按「追加」的人才看得到 */}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
              {d.cancel}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {busy ? d.submitting : d.submit}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
