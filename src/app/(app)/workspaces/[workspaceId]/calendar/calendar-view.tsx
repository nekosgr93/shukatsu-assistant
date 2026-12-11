'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Notice } from '@/components/ui';
import type { CalendarView as View, LocalDate } from '@/lib/events/time';
import type { ApplicationChoice, CalendarEvent, EventResult } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { CalendarToolbar } from './calendar-toolbar';
import { EventCard } from './event-card';
import { EventFormDialog, type FormTarget } from './event-form-dialog';
import { MonthGrid } from './month-grid';
import { StatusPrompt } from './status-prompt';
import { WeekGrid } from './week-grid';

export type CalendarViewProps = {
  workspaceId: string;
  readOnly: boolean;
  timezone: string;
  today: LocalDate;
  view: View;
  date: LocalDate;
  events: CalendarEvent[];
  applications: ApplicationChoice[];
};

/** 行事曆：工具列＋月檢視或週檢視，以及新增、編輯的表單、行程卡片、進捗詢問。 */
export function CalendarView(props: CalendarViewProps) {
  const { workspaceId, readOnly, timezone, today, view, date, events, applications } = props;
  const router = useRouter();
  const [form, setForm] = useState<FormTarget | null>(null);
  const [card, setCard] = useState<{ event: CalendarEvent; anchor: HTMLElement } | null>(null);
  const [suggestion, setSuggestion] = useState<EventResult['suggestion'] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const closeCard = useCallback(() => setCard(null), []);

  const onSaved = (res: EventResult) => {
    setForm(null);
    setNotice(null);
    if (res.suggestion) setSuggestion(res.suggestion);
    router.refresh();
  };

  const Grid = view === 'month' ? MonthGrid : WeekGrid;
  return (
    <div className="space-y-4">
      <CalendarToolbar view={view} date={date} today={today} />
      {notice && <Notice tone="success">{notice}</Notice>}
      <Grid
        key={`${view}-${date}`}
        date={date}
        today={today}
        timezone={timezone}
        events={events}
        readOnly={readOnly}
        onSlotClick={(start) => {
          setCard(null);
          setForm({ mode: 'create', start });
        }}
        onEventClick={(event, anchor) => setCard({ event, anchor })}
      />
      {card && (
        <EventCard
          workspaceId={workspaceId}
          timezone={timezone}
          readOnly={readOnly}
          event={card.event}
          anchor={card.anchor}
          onClose={closeCard}
          onEdit={() => {
            setForm({ mode: 'edit', event: card.event });
            setCard(null);
          }}
          onDeleted={() => {
            setCard(null);
            router.refresh();
          }}
        />
      )}
      {form && (
        <EventFormDialog
          workspaceId={workspaceId}
          timezone={timezone}
          applications={applications}
          target={form}
          onClose={() => setForm(null)}
          onSaved={onSaved}
        />
      )}
      {suggestion && (
        <StatusPrompt
          workspaceId={workspaceId}
          suggestion={suggestion}
          onDone={(changed) => {
            setSuggestion(null);
            if (changed) {
              setNotice(ja.events.statusChanged);
              router.refresh();
            }
          }}
        />
      )}
    </div>
  );
}
