'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { fetchApplicationDetail } from '@/lib/applications/actions';
import { PRIORITIES, TEXT_LIMITS } from '@/lib/applications/constants';
import { formatDate, formatDateTime, formatDay } from '@/lib/applications/format';
import type { ApplicationDetail, ApplicationRow } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import type { TableContext } from './applications-table';
import { ApplicationEvents } from './application-events';
import { BadgeSelect, EditableText, isSafeUrl, LinkCell, SourceSelect, type BadgeChoice } from './cells';

const col = ja.applications.columns;
const t = ja.applications.detail;
const PRIORITY_CHOICES: BadgeChoice[] = PRIORITIES.map((p) => ({ value: p.value, label: p.label, color: p.color }));

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-2 py-1.5">
      <dt className="pt-0.5 text-xs text-stone-500">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

/** 右側的詳細側欄：全部欄位（可編輯）、進捗變更紀錄、求人原文、刪除。 */
export function DetailPanel({
  row,
  ctx,
  onClose,
  onDelete,
}: {
  row: ApplicationRow;
  ctx: TableContext;
  onClose: () => void;
  onDelete: () => Promise<boolean>;
}) {
  const ref = useRef<HTMLElement>(null);
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const { readOnly, workspaceId, timezone } = ctx;

  // 開啟時、以及 server 確認更新後（updatedAt 變了）重新讀紀錄和行程
  useEffect(() => {
    let alive = true;
    fetchApplicationDetail(workspaceId, row.id)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        setLoadedAt(Date.now()); // 判斷行程是否已結束的基準時間（render 中不能呼叫 Date.now）
      })
      .catch(() => alive && setDetail({ history: [], events: [] }));
    return () => {
      alive = false;
    };
  }, [workspaceId, row.id, row.updatedAt]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 編輯中的輸入框、展開中的選單先處理自己的 Esc
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select')) return;
      if (ref.current?.querySelector('[aria-expanded="true"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const text = (id: 'company' | 'jobTitle' | 'industry' | 'location' | 'salary' | 'memo') => (
    <EditableText
      label={col[id]}
      value={row[id]}
      readOnly={readOnly}
      multiline={id === 'memo'}
      maxLength={TEXT_LIMITS[id]}
      onCommit={(v) => ctx.onPatch(row.id, { [id]: v })}
    />
  );

  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-900/10" aria-hidden onClick={onClose} />
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t.title(row.company)}
        className="fixed top-0 right-0 z-50 flex h-full w-full max-w-lg flex-col border-l border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-stone-200 px-5 py-3">
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{row.company}</h2>
          <button
            type="button"
            aria-label={t.close}
            className="rounded px-2 py-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          <dl className="divide-y divide-stone-100">
            <Row label={col.company}>{text('company')}</Row>
            <Row label={col.jobTitle}>
              <LinkCell title={row.jobTitle} url={row.jobUrl} readOnly={readOnly} onSave={(patch) => ctx.onPatch(row.id, patch)} />
            </Row>
            <Row label={col.status}>
              <BadgeSelect
                label={col.status}
                value={row.statusOptionId}
                choices={ctx.options.map((o) => ({ value: o.id, label: o.label, color: o.color }))}
                readOnly={readOnly}
                onChange={(v) => ctx.onStatus(row.id, v)}
              />
            </Row>
            <Row label={col.priority}>
              <BadgeSelect
                label={col.priority}
                value={row.priority}
                choices={PRIORITY_CHOICES}
                readOnly={readOnly}
                onChange={(v) => ctx.onPatch(row.id, { priority: v as ApplicationRow['priority'] })}
              />
            </Row>
            <Row label={col.industry}>{text('industry')}</Row>
            <Row label={col.jobUrl}>
              <EditableText
                label={col.jobUrl}
                type="url"
                value={row.jobUrl}
                maxLength={TEXT_LIMITS.jobUrl}
                readOnly={readOnly}
                display={
                  isSafeUrl(row.jobUrl) ? (
                    <a href={row.jobUrl} target="_blank" rel="noopener noreferrer" className="break-all text-blue-700 underline">
                      {row.jobUrl}
                    </a>
                  ) : undefined
                }
                onCommit={(v) => ctx.onPatch(row.id, { jobUrl: v })}
              />
            </Row>
            <Row label={col.appliedOn}>
              <EditableText
                label={col.appliedOn}
                type="date"
                value={row.appliedOn ?? ''}
                display={formatDay(row.appliedOn)}
                readOnly={readOnly}
                onCommit={(v) => ctx.onPatch(row.id, { appliedOn: v || null })}
              />
            </Row>
            <Row label={col.location}>{text('location')}</Row>
            <Row label={col.salary}>{text('salary')}</Row>
            <Row label={col.source}>
              <SourceSelect
                label={col.source}
                value={row.sourceOptionId}
                options={ctx.sourceOptions}
                readOnly={readOnly}
                onChange={(v) => ctx.onPatch(row.id, { sourceOptionId: v })}
              />
            </Row>
            <Row label={col.memo}>{text('memo')}</Row>
            <Row label={col.updatedAt}>
              <span className="text-stone-600">{formatDate(row.updatedAt, timezone)}</span>
            </Row>
          </dl>

          <section>
            <h3 className="mb-2 text-sm font-semibold">{t.events}</h3>
            {detail === null ? (
              <p className="text-xs text-stone-400">…</p>
            ) : (
              <ApplicationEvents workspaceId={workspaceId} timezone={timezone} events={detail.events} now={loadedAt} />
            )}
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">{t.history}</h3>
            {detail === null ? (
              <p className="text-xs text-stone-400">…</p>
            ) : detail.history.length === 0 ? (
              <p className="text-xs text-stone-500">{t.noHistory}</p>
            ) : (
              <ol className="space-y-1 text-sm">
                {detail.history.map((h, i) => (
                  <li key={`${h.changedAt}-${i}`} className="flex flex-wrap gap-x-3">
                    <span>{h.fromLabel ? `${h.fromLabel} → ${h.toLabel}` : h.toLabel}</span>
                    <span className="text-xs leading-5 text-stone-500 tabular-nums">{formatDateTime(h.changedAt, timezone)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {row.postingText && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">{t.postingText}</h3>
              <div className="max-h-96 overflow-y-auto rounded-md bg-stone-50 p-3 text-sm whitespace-pre-wrap">
                {row.postingText}
              </div>
            </section>
          )}
        </div>

        {!readOnly && (
          <div className="border-t border-stone-200 px-5 py-3">
            <Button
              type="button"
              variant="danger"
              disabled={deleting}
              onClick={async () => {
                if (!window.confirm(t.confirmDelete(row.company))) return;
                setDeleting(true);
                const ok = await onDelete();
                if (!ok) setDeleting(false);
              }}
            >
              {t.delete}
            </Button>
          </div>
        )}
      </aside>
    </>
  );
}
