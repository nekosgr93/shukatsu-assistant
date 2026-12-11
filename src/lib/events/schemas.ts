import { z } from 'zod';
import { ja } from '@/messages/ja';
import { EVENT_FORMATS, EVENT_KINDS } from './constants';

const t = ja.events;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

const localDateTime = z.string().regex(LOCAL_DATETIME, { error: t.invalidTime });

export const eventInputSchema = z.object({
  kind: z.enum(EVENT_KINDS, { error: t.invalidKind }),
  applicationId: z.uuid({ error: t.applicationNotFound }).nullable(),
  counterpart: z.string().trim().max(100, { error: t.counterpartTooLong }),
  start: localDateTime,
  end: localDateTime,
  format: z.enum(EVENT_FORMATS, { error: t.invalidFormat }).nullable(),
  location: z.string().trim().max(2000, { error: t.locationTooLong }),
  note: z.string().trim().max(5000, { error: t.noteTooLong }),
});
