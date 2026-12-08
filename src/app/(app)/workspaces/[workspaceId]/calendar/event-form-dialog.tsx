'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Notice, Select, Textarea } from '@/components/ui';
import { createEvent, updateEvent } from '@/lib/events/actions';
import { EVENT_FORMATS, EVENT_KINDS, type EventFormat, type EventKind } from '@/lib/events/constants';
import { addMinutesLocal, utcToLocal, type LocalDateTime } from '@/lib/events/time';
import type { ApplicationChoice, CalendarEvent, EventInput, EventResult } from '@/lib/events/types';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';

const t = ja.events;
const f = t.form;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type FormTarget = { mode: 'create'; start: LocalDateTime } | { mode: 'edit'; event: CalendarEvent };

const minutes = (local: LocalDateTime) => new Date(`${local}:00Z`).getTime() / 60000;

function initialValues(target: FormTarget, timezone: string): EventInput {
  if (target.mode === 'create') {
    return {
      kind: 'first',
      applicationId: null,
      counterpart: '',
      start: target.start,
      end: addMinutesLocal(target.start, 60),
      format: null,
      location: '',
      note: '',
    };
  }
  const e = target.event;
  return {
    kind: e.kind,
    applicationId: e.applicationId,
    counterpart: e.counterpart,
    start: utcToLocal(e.startsAt, timezone),
    end: utcToLocal(e.endsAt, timezone),
    format: e.format,
    location: e.location,
    note: e.note,
  };
}

/** 新增、編輯行程的表單。時間是使用者時區的牆上時間，server 端轉成 UTC。 */
export function EventFormDialog({
  workspaceId,
  timezone,
  applications,
  target,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  timezone: string;
  applications: ApplicationChoice[];
  target: FormTarget;
  onClose: () => void;
  onSaved: (res: EventResult) => void;
}) {
  const [values, setValues] = useState<EventInput>(() => initialValues(target, timezone));
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<EventInput>) => setValues((v) => ({ ...v, ...patch }));

  // 改開始時間時，結束時間跟著平移，保持原本的長度。
  const onStart = (start: string) => {
    if (LOCAL_DATETIME.test(start) && LOCAL_DATETIME.test(values.start) && LOCAL_DATETIME.test(values.end)) {
      set({ start, end: addMinutesLocal(start, minutes(values.end) - minutes(values.start)) });
    } else {
      set({ start });
    }
  };

  const q = search.trim().toLowerCase();
  const choices = applications.filter((a) => a.id === values.applicationId || !q || a.company.toLowerCase().includes(q));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const input = { ...values, counterpart: values.counterpart.trim(), location: values.location.trim(), note: values.note.trim() };
    const res = await safeCall(() =>
      target.mode === 'create' ? createEvent(workspaceId, input) : updateEvent(workspaceId, target.event.id, input),
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res);
  };

  const title = target.mode === 'create' ? f.createTitle : f.editTitle;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-900/30" aria-hidden onClick={busy ? undefined : onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-center border-b border-stone-200 px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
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
        <form onSubmit={submit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && <Notice tone="error">{error}</Notice>}
          <Field label={f.kind}>
            <Select value={values.kind} onChange={(e) => set({ kind: e.target.value as EventKind })}>
              {EVENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t.kinds[k]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1">
            <Field label={f.application}>
              <Select value={values.applicationId ?? ''} onChange={(e) => set({ applicationId: e.target.value || null })}>
                <option value="">{f.noApplication}</option>
                {choices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.jobTitle ? `${a.company}（${a.jobTitle}）` : a.company}
                  </option>
                ))}
              </Select>
            </Field>
            <Input
              type="search"
              aria-label={f.applicationSearch}
              placeholder={f.applicationSearch}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Field label={f.counterpart}>
            <Input placeholder={f.counterpartHint} value={values.counterpart} onChange={(e) => set({ counterpart: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.start}>
              <Input type="datetime-local" required value={values.start} onChange={(e) => onStart(e.target.value)} />
            </Field>
            <Field label={f.end}>
              <Input type="datetime-local" required value={values.end} onChange={(e) => set({ end: e.target.value })} />
            </Field>
          </div>
          <Field label={f.format}>
            <Select value={values.format ?? ''} onChange={(e) => set({ format: (e.target.value || null) as EventFormat | null })}>
              <option value="">{f.noFormat}</option>
              {EVENT_FORMATS.map((k) => (
                <option key={k} value={k}>
                  {t.formats[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={f.location}>
            <Input value={values.location} onChange={(e) => set({ location: e.target.value })} />
          </Field>
          <Field label={f.note}>
            <Textarea value={values.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
              {f.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? f.saving : f.save}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
