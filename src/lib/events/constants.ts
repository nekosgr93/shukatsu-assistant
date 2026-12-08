// 行程的種類與形式。值和 DB 的 check 一致（supabase/migrations/20261210000001_events.sql）。
export const EVENT_KINDS = ['casual', 'first', 'second', 'final', 'other', 'agent'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_FORMATS = ['online', 'onsite', 'phone'] as const;
export type EventFormat = (typeof EVENT_FORMATS)[number];
