'use client';

import { useRef, useState, useTransition } from 'react';
import { Badge, STATUS_COLORS } from '@/components/badge';
import { Button, Input, Notice, Select } from '@/components/ui';
import { STAGES } from '@/lib/applications/constants';
import type { StatusOption } from '@/lib/applications/types';
import { saveStatusOptions } from '@/lib/status-options/actions';
import {
  isDirty,
  moveOption,
  removeOption,
  restoreOption,
  toDraft,
  toPayload,
  type DraftOption,
} from '@/lib/status-options/draft';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';
import { useLeaveGuard } from './use-leave-guard';

const t = ja.statusOptions;
const INHERIT = 'inherit';

function stageToValue(stage: number | null) {
  return stage === null ? INHERIT : String(stage);
}
function valueToStage(v: string): number | null {
  return v === INHERIT ? null : Number(v);
}

function StageSelect({ value, onChange, disabled }: { value: number | null; onChange: (s: number | null) => void; disabled?: boolean }) {
  return (
    <Select
      aria-label={t.stage}
      value={stageToValue(value)}
      onChange={(e) => onChange(valueToStage(e.target.value))}
      disabled={disabled}
      className="w-40"
    >
      {STAGES.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
      <option value={INHERIT}>{t.inheritStage}</option>
    </Select>
  );
}

function ColorSelect({ value, onChange, disabled }: { value: string; onChange: (c: string) => void; disabled?: boolean }) {
  return (
    <Select aria-label={t.color} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-28">
      {STATUS_COLORS.map((c) => (
        <option key={c} value={c}>
          {t.colors[c]}
        </option>
      ))}
    </Select>
  );
}

const EMPTY_NEW = { label: '', stage: 1 as number | null, color: 'gray' };

/** 進捗選項的編輯器：所有修改先改草稿，按「保存」一次送出。使用中的選項不能刪除。 */
export function StatusOptionsEditor({
  workspaceId,
  options,
  counts,
  readOnly,
}: {
  workspaceId: string;
  options: StatusOption[];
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

  function edit(rowKey: string, patch: Partial<DraftOption>) {
    setNotice(null);
    setDraft((d) => d.map((o) => (o.rowKey === rowKey ? { ...o, ...patch } : o)));
  }
  function change(next: (d: DraftOption[]) => DraftOption[]) {
    setNotice(null);
    setDraft(next);
  }

  function save() {
    setNotice(null);
    startTransition(async () => {
      const res = await safeCall(() => saveStatusOptions(workspaceId, toPayload(draft)));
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
      <p className="text-sm text-stone-600">{t.description}</p>
      <p className="text-xs text-stone-500">{t.stageHint}</p>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      <ul className="divide-y divide-stone-200 rounded-md border border-stone-200">
        {draft.map((o, i) => {
          const n = o.id ? (counts[o.id] ?? 0) : 0;
          const original = saved.find((s) => s.id === o.id);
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
                <StageSelect value={o.stage} disabled={disabled || o.deleted} onChange={(stage) => edit(o.rowKey, { stage })} />
                <ColorSelect value={o.color} disabled={disabled || o.deleted} onChange={(color) => edit(o.rowKey, { color })} />
                <span className="text-xs text-stone-500">
                  {o.deleted ? t.pendingDelete : n > 0 ? t.inUseNoDelete(n) : ''}
                </span>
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
                        title={n > 0 ? t.inUseNoDelete(n) : undefined}
                        disabled={disabled || n > 0}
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
          <StageSelect value={newOption.stage} onChange={(stage) => setNewOption({ ...newOption, stage })} />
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
