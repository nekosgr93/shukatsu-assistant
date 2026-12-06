'use client';

import { useState, useTransition } from 'react';
import { Badge, STATUS_COLORS } from '@/components/badge';
import { Button, Input, Notice, Select } from '@/components/ui';
import type { ActionResult } from '@/lib/action-result';
import { STAGES } from '@/lib/applications/constants';
import type { StatusOption } from '@/lib/applications/types';
import {
  createStatusOption,
  deleteStatusOption,
  moveStatusOption,
  updateStatusOption,
  type StatusOptionInput,
} from '@/lib/status-options/actions';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';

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

/** workspace 設定頁的「進捗の選択肢」編輯區塊。每次變更立即存檔。 */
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
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState('');
  const [draft, setDraft] = useState<StatusOptionInput>({ label: '', stage: 1, color: 'gray' });

  function run(action: () => Promise<ActionResult>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await safeCall(action);
      if (!res.ok) setError(res.error);
      else onOk?.();
    });
  }

  function save(o: StatusOption, patch: Partial<StatusOptionInput>) {
    const input = { label: o.label, stage: o.stage, color: o.color, ...patch };
    run(() => updateStatusOption(workspaceId, o.id, input));
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">{t.description}</p>
      <p className="text-xs text-stone-500">{t.stageHint}</p>
      {error && <Notice tone="error">{error}</Notice>}

      <ul className="divide-y divide-stone-200 rounded-md border border-stone-200">
        {options.map((o, i) => {
          const n = counts[o.id] ?? 0;
          return (
            // key 含內容：存檔後用 server 回傳的值重建輸入框
            <li key={`${o.id}:${o.label}:${o.stage}:${o.color}`} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-32 shrink-0">
                  <Badge color={o.color}>{o.label}</Badge>
                </span>
                <Input
                  aria-label={t.label}
                  defaultValue={o.label}
                  maxLength={50}
                  disabled={readOnly || pending}
                  className="w-40"
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== o.label) save(o, { label: v });
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                <StageSelect value={o.stage} disabled={readOnly || pending} onChange={(stage) => save(o, { stage })} />
                <ColorSelect value={o.color} disabled={readOnly || pending} onChange={(color) => save(o, { color })} />
                <span className="text-xs text-stone-500">{n > 0 ? t.inUse(n) : ''}</span>
                {!readOnly && (
                  <span className="ml-auto flex gap-1">
                    <Button
                      type="button"
                      variant="secondary"
                      className="px-2 py-1"
                      aria-label={t.moveUp}
                      disabled={pending || i === 0}
                      onClick={() => run(() => moveStatusOption(workspaceId, o.id, 'up'))}
                    >
                      ↑
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      className="px-2 py-1"
                      aria-label={t.moveDown}
                      disabled={pending || i === options.length - 1}
                      onClick={() => run(() => moveStatusOption(workspaceId, o.id, 'down'))}
                    >
                      ↓
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      className="px-2 py-1 text-red-700"
                      disabled={pending || options.length <= 1}
                      onClick={() => {
                        if (n > 0) {
                          setDeleting(deleting === o.id ? null : o.id);
                          setReassignTo('');
                        } else if (window.confirm(t.confirmDeleteUnused(o.label))) {
                          run(() => deleteStatusOption(workspaceId, o.id, null));
                        }
                      }}
                    >
                      {ja.common.delete}
                    </Button>
                  </span>
                )}
              </div>

              {deleting === o.id && (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-3 text-sm">
                  <span className="w-full text-red-800">{t.reassignLabel(n)}</span>
                  <Select aria-label={t.reassignRequired} value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} className="w-48">
                    <option value="">—</option>
                    {options
                      .filter((x) => x.id !== o.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                  </Select>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={pending || !reassignTo}
                    onClick={() => run(() => deleteStatusOption(workspaceId, o.id, reassignTo), () => setDeleting(null))}
                  >
                    {t.confirmDelete}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setDeleting(null)}>
                    {ja.common.cancel}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!readOnly && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createStatusOption(workspaceId, draft), () => setDraft({ label: '', stage: 1, color: 'gray' }));
          }}
        >
          <Input
            aria-label={t.label}
            placeholder={t.newLabelPlaceholder}
            value={draft.label}
            maxLength={50}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            className="w-40"
          />
          <StageSelect value={draft.stage} onChange={(stage) => setDraft({ ...draft, stage })} />
          <ColorSelect value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
          <Button type="submit" variant="secondary" disabled={pending || !draft.label.trim()}>
            {t.add}
          </Button>
        </form>
      )}
    </div>
  );
}
