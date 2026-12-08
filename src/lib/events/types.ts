import type { ActionResult } from '@/lib/action-result';
import type { StatusOption } from '@/lib/applications/types';
import type { EventFormat, EventKind } from './constants';
import type { LocalDateTime } from './time';

/** 畫面用的行程。startsAt／endsAt 是 ISO（UTC）；company 來自連結的應募。 */
export type CalendarEvent = {
  id: string;
  kind: EventKind;
  applicationId: string | null;
  company: string | null;
  counterpart: string;
  startsAt: string;
  endsAt: string;
  format: EventFormat | null;
  location: string;
  note: string;
};

/** 表單送出的值。start／end 是使用者時區的牆上時間，server 端轉成 UTC。 */
export type EventInput = {
  kind: EventKind;
  applicationId: string | null;
  counterpart: string;
  start: LocalDateTime;
  end: LocalDateTime;
  format: EventFormat | null;
  location: string;
  note: string;
};

/** 儲存結果；suggestion：建議把連結的應募改成這個進捗（只是建議，沒有改）。 */
export type EventResult = ActionResult & {
  event?: CalendarEvent;
  suggestion?: { applicationId: string; option: StatusOption };
};

/** 行程表單的應募選項。 */
export type ApplicationChoice = { id: string; company: string; jobTitle: string };
