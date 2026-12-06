// Drizzle 的資料表定義，只給查詢用。DB 結構（check、外鍵、RLS、trigger）以 supabase/migrations 為準；
// 這裡只寫欄位。改 migration 後要同步修改這個檔案，並執行 `pnpm db:check` 比對。
// 時間與日期一律用 mode: 'string'，方便直接傳給 client component。
import { boolean, date, integer, pgTable, smallint, text, time, timestamp, uuid } from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  userId: uuid('user_id').primaryKey(),
  displayName: text('display_name').notNull(),
  notifyEmail: text('notify_email').notNull(),
  timezone: text('timezone').notNull(),
  digestEnabled: boolean('digest_enabled').notNull(),
  digestTime: time('digest_time').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').notNull(),
  name: text('name').notNull(),
  startedOn: date('started_on', { mode: 'string' }).notNull(),
  note: text('note').notNull().default(''),
  archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'string' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const statusOptions = pgTable('status_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull(),
  label: text('label').notNull(),
  stage: smallint('stage'),
  color: text('color').notNull(),
  sortOrder: integer('sort_order').notNull(),
});
