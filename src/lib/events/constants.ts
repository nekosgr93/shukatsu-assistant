// 行程的種類與形式。值和 DB 的 check 一致（db/migrations/20261213000001_baseline.sql）。
export const EVENT_KINDS = ['casual', 'first', 'second', 'final', 'other', 'agent'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_FORMATS = ['online', 'onsite', 'phone'] as const;
export type EventFormat = (typeof EVENT_FORMATS)[number];
