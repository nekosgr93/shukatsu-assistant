'use client';

import { useRef, useState, useTransition } from 'react';
import { Badge } from '@/components/badge';
import { Button, Input, Notice } from '@/components/ui';
import type { SourceOption } from '@/lib/applications/types';
import { safeCall } from '@/lib/safe-call';
import { saveSourceOptions } from '@/lib/source-options/actions';
import { isDirty, toDraft, toPayload, type SourceDraftOption } from '@/lib/source-options/draft';
import { moveOption, removeOption, restoreOption } from '@/lib/status-options/draft';
import { ja } from '@/messages/ja';
import { ColorSelect } from '@/components/color-select';
import { useLeaveGuard } from '../status-options/use-leave-guard';

// 共用的文字（名前、色、保存など）沿用進捗選項的
const t = ja.statusOptions;
const s = ja.sourceOptions;

const EMPTY_NEW = { label: '', color: 'gray' };

/**
 * 來源選項的編輯器：所有修改先改草稿，按「保存」一次送出。
 * 和進捗不同：沒有到達階段；使用中的選項也可以刪除（保存前先確認，那些應募會變成未設定）。
 */
export function SourceOptionsEditor({
  workspaceId,
  options,
  counts,
  readOnly,
}: {
  workspaceId: string;
  options: SourceOption[];
  counts: Record<string, number>;
  readOnly: boolean;
}) {
  const [saved, setSaved] = useState(options);
  const [draft, setDraft] = useState(() => toDraft(options));
  const [newOption, setNewOption] = useState(EMPTY_NEW);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const nextKey = useRef(1);

  const dirty = !readOnly && isDirty(draft, saved);
  useLeaveGuard(dirty, t.leaveConfirm);

  function edit(rowKey: string, patch: Partial<SourceDraftOption>) {
    setNotice(null);
    setDraft((d) => d.map((o) => (o.rowKey === rowKey ? { ...o, ...patch } : o)));
  }
  function change(next: (d: SourceDraftOption[]) => SourceDraftOption[]) {
    setNotice(null);
    setDraft(next);
  }

  function save() {
    setNotice(null);
    const unsetCount = draft.reduce((sum, o) => sum + (o.deleted && o.id ? (counts[o.id] ?? 0) : 0), 0);
    if (unsetCount > 0 && !window.confirm(s.deleteUnsetsConfirm(unsetCount))) return;
    startTransition(async () => {
      const res = await safeCall(() => saveSourceOptions(workspaceId, toPayload(draft)));
      if (!res.ok) {
        setNotice({ tone: 'error', text: res.error });
        return;
      }
      if (res.options) {
        setSaved(res.options);
        setDraft(toDraft(res.options));
      }
      setNotice({ tone: 'success', text: t.saved });
    });
  }

  const disabled = readOnly || pending;

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">{s.description}</p>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {draft.length > 0 && (
        <ul className="divide-y divide-stone-200 rounded-md border border-stone-200">
          {draft.map((o, i) => {
            const n = o.id ? (counts[o.id] ?? 0) : 0;
            const original = saved.find((x) => x.id === o.id);
            return (
              <li
                key={o.rowKey}
                aria-label={original?.label ?? o.label}
                className={o.deleted ? 'bg-stone-50 p-3 opacity-50' : 'p-3'}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-32 shrink-0">
                    <Badge color={o.color}>{o.label.trim() || '—'}</Badge>
                  </span>
                  <Input
                    aria-label={t.label}
                    value={o.label}
                    maxLength={50}
                    disabled={disabled || o.deleted}
                    className="w-40"
                    onChange={(e) => edit(o.rowKey, { label: e.target.value })}
                  />
                  <ColorSelect value={o.color} disabled={disabled || o.deleted} onChange={(color) => edit(o.rowKey, { color })} />
                  <span className="text-xs text-stone-500">{o.deleted ? t.pendingDelete : n > 0 ? t.inUse(n) : ''}</span>
                  {!readOnly && (
                    <span className="ml-auto flex gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-2 py-1"
                        aria-label={t.moveUp}
                        disabled={disabled || i === 0}
                        onClick={() => change((d) => moveOption(d, o.rowKey, 'up'))}
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-2 py-1"
                        aria-label={t.moveDown}
                        disabled={disabled || i === draft.length - 1}
                        onClick={() => change((d) => moveOption(d, o.rowKey, 'down'))}
                      >
                        ↓
                      </Button>
                      {o.deleted ? (
                        <Button type="button" variant="secondary" className="px-2 py-1" disabled={disabled} onClick={() => change((d) => restoreOption(d, o.rowKey))}>
                          {t.undoDelete}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-2 py-1 text-red-700"
                          disabled={disabled}
                          onClick={() => change((d) => removeOption(d, o.rowKey))}
                        >
                          {ja.common.delete}
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const rowKey = `new-${nextKey.current++}`;
            change((d) => [...d, { rowKey, id: null, ...newOption, deleted: false }]);
            setNewOption(EMPTY_NEW);
          }}
        >
          <Input
            aria-label={t.label}
            placeholder={t.newLabelPlaceholder}
            value={newOption.label}
            maxLength={50}
            onChange={(e) => setNewOption({ ...newOption, label: e.target.value })}
            className="w-40"
          />
          <ColorSelect value={newOption.color} onChange={(color) => setNewOption({ ...newOption, color })} />
          <Button type="submit" variant="secondary" disabled={pending || !newOption.label.trim()}>
            {t.add}
          </Button>
        </form>
      )}

      {dirty && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
          <span className="text-amber-900">{t.unsaved}</span>
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => change(() => toDraft(saved))}>
              {t.discard}
            </Button>
            <Button type="button" disabled={pending} onClick={save}>
              {t.save}
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
