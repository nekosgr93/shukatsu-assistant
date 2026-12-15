// Drizzle 的資料表定義，只給查詢用。DB 結構（check、外鍵、RLS、trigger）以 db/migrations 為準；
// 這裡只寫欄位。改 migration 後要同步修改這個檔案，並執行 `pnpm db:check` 比對。
// 時間與日期一律用 mode: 'string'，方便直接傳給 client component。
// 例外：Better Auth 的表格用 Date（adapter 讀寫的是 Date）。
import { boolean, date, integer, jsonb, pgTable, smallint, text, time, timestamp, uuid } from 'drizzle-orm/pg-core';

// Better Auth 的表格（src/lib/auth/auth.ts 的 Drizzle adapter 使用）。欄位名稱照 Better Auth 的 schema。
// app_server 直接讀寫，不經過 withUser。
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable('accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const profiles = pgTable('profiles', {
  userId: text('user_id').primaryKey(),
  displayName: text('display_name').notNull(),
  notifyEmail: text('notify_email').notNull(),
  timezone: text('timezone').notNull(),
  digestEnabled: boolean('digest_enabled').notNull(),
  digestTime: time('digest_time').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull(),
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

export const sourceOptions = pgTable('source_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull(),
  label: text('label').notNull(),
  color: text('color').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const applications = pgTable('applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull(),
  company: text('company').notNull(),
  jobTitle: text('job_title').notNull().default(''),
  industry: text('industry').notNull().default(''),
  priority: text('priority', { enum: ['high', 'normal', 'low'] }).notNull().default('normal'),
  statusOptionId: uuid('status_option_id').notNull(),
  stage: smallint('stage').notNull(),
  memo: text('memo').notNull().default(''),
  jobUrl: text('job_url').notNull().default(''),
  appliedOn: date('applied_on', { mode: 'string' }),
  location: text('location').notNull().default(''),
  salary: text('salary').notNull().default(''),
  sourceOptionId: uuid('source_option_id'),
  postingText: text('posting_text').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const statusChanges = pgTable('status_changes', {
  id: uuid('id').primaryKey().defaultRandom(),
  applicationId: uuid('application_id').notNull(),
  fromLabel: text('from_label'),
  toLabel: text('to_label').notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id').notNull(),
  kind: text('kind', { enum: ['casual', 'first', 'second', 'final', 'other', 'agent'] }).notNull(),
  applicationId: uuid('application_id'),
  counterpart: text('counterpart').notNull().default(''),
  startsAt: timestamp('starts_at', { withTimezone: true, mode: 'string' }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true, mode: 'string' }).notNull(),
  format: text('format', { enum: ['online', 'onsite', 'phone'] }),
  location: text('location').notNull().default(''),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

export const savedViews = pgTable('saved_views', {
  workspaceId: uuid('workspace_id').primaryKey(),
  filters: jsonb('filters').notNull().default({}),
  sort: jsonb('sort').notNull().default([]),
  columns: jsonb('columns').notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});
