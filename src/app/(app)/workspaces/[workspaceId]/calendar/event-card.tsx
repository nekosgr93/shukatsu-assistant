'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Notice } from '@/components/ui';
import { deleteEvent } from '@/lib/events/actions';
import { utcToLocal } from '@/lib/events/time';
import type { CalendarEvent } from '@/lib/events/types';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';
import { eventTitle } from '@/lib/events/format';

const t = ja.events;
const CARD_WIDTH = 320;

/** 「12/9 10:00〜11:00」；結束在別天時，結束也加上日期。 */
function timeRange(e: CalendarEvent, timezone: string): string {
  const s = utcToLocal(e.startsAt, timezone);
  const end = utcToLocal(e.endsAt, timezone);
  const md = (l: string) => `${Number(l.slice(5, 7))}/${Number(l.slice(8, 10))}`;
  const endText = end.slice(0, 10) === s.slice(0, 10) ? end.slice(11) : `${md(end)} ${end.slice(11)}`;
  return `${md(s)} ${s.slice(11)}〜${endText}`;
}

/** 點行程時，在行程旁邊顯示的卡片。Esc 或點外面關閉。 */
export function EventCard({
  workspaceId,
  timezone,
  readOnly,
  event,
  anchor,
  onClose,
  onEdit,
  onDeleted,
}: {
  workspaceId: string;
  timezone: string;
  readOnly: boolean;
  event: CalendarEvent;
  anchor: HTMLElement;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 放在行程右邊，超出視窗時改放左邊。
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const left = r.right + 8 + CARD_WIDTH > window.innerWidth ? Math.max(8, r.left - 8 - CARD_WIDTH) : r.right + 8;
    const height = ref.current?.offsetHeight ?? 0;
    const top = Math.max(8, Math.min(r.top, window.innerHeight - height - 8));
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchor.contains(target)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [anchor, onClose]);

  const remove = async () => {
    if (!window.confirm(t.confirmDelete)) return;
    setBusy(true);
    setError(null);
    const res = await safeCall(() => deleteEvent(workspaceId, event.id));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDeleted();
  };

  const title = eventTitle(event);
  const isUrl = /^https?:\/\//i.test(event.location);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      style={{ top: pos.top, left: pos.left, width: CARD_WIDTH }}
      className="fixed z-30 space-y-2 rounded-lg border border-stone-200 bg-white p-4 text-sm shadow-xl"
    >
      <div className="flex items-start gap-2">
        <h3 className="font-semibold break-all">{title}</h3>
        <button
          type="button"
          aria-label={t.close}
          className="ml-auto rounded px-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      {/* 沒有連結應募時，相手已經是標題，不再重複顯示。 */}
      {event.company && event.counterpart && (
        <p className="break-all text-stone-700">
          {t.form.counterpart}：{event.counterpart}
        </p>
      )}
      <p className="text-stone-700">{timeRange(event, timezone)}</p>
      {event.format && <p className="text-stone-700">{t.formats[event.format]}</p>}
      {event.location &&
        (isUrl ? (
          <a href={event.location} target="_blank" rel="noreferrer" className="block break-all text-blue-700 underline">
            {event.location}
          </a>
        ) : (
          <p className="break-all text-stone-700">{event.location}</p>
        ))}
      {event.note && <p className="whitespace-pre-wrap text-stone-600">{event.note}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {event.applicationId && (
          <Link href={`/workspaces/${workspaceId}/applications?app=${event.applicationId}`} className="text-stone-700 underline">
            {t.openApplication}
          </Link>
        )}
        {!readOnly && (
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={onEdit} className="px-3 py-1">
              {t.edit}
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={remove} className="px-3 py-1">
              {t.delete}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
