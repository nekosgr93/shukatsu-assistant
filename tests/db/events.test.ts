import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fetchApplicationDetail } from '@/lib/applications/actions';
import { createEvent, deleteEvent, updateEvent } from '@/lib/events/actions';
import { loadCalendarPage, loadHomePage } from '@/lib/events/queries';
import type { EventInput } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { todayIn } from '@/lib/workspaces/queries';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

const t = ja.events;
let U: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  U = await createTestUser('events');
  actAs(U);
});
beforeEach(async () => {
  ws = await makeWorkspace(U);
});
afterAll(async () => {
  actAs(null);
  await deleteTestUser(U);
  await closeAdmin();
});

const addApp = async (company: string, label = '書類審査中', wsId = ws.id, options = ws.options) =>
  (await admin`insert into applications (workspace_id, company, status_option_id, stage)
    values (${wsId}, ${company}, ${options[label]}, 1) returning id`)[0].id as string;

const input = (over: Partial<EventInput> = {}): EventInput => ({
  kind: 'first',
  applicationId: null,
  counterpart: '',
  start: '2026-12-09T10:00',
  end: '2026-12-09T11:00',
  format: null,
  location: '',
  note: '',
  ...over,
});

const count = async () => Number((await admin`select count(*) from events where workspace_id = ${ws.id}`)[0].count);

async function expectRejected(p: Promise<unknown>, error: string) {
  const before = await count();
  await expect(p).resolves.toEqual({ ok: false, error });
  expect(await count()).toBe(before);
}

describe('createEvent', () => {
  it('creates an event and stores UTC', async () => {
    const app = await addApp('A社');
    const res = await createEvent(ws.id, input({ applicationId: app, format: 'online', location: ' https://meet ' }));
    expect(res.ok).toBe(true);
    expect(res.event).toMatchObject({ kind: 'first', applicationId: app, company: 'A社', format: 'online', location: 'https://meet' });

    const [row] = await admin`select starts_at, ends_at from events where id = ${res.event!.id}`;
    expect((row.starts_at as Date).toISOString()).toBe('2026-12-09T01:00:00.000Z');
    expect((row.ends_at as Date).toISOString()).toBe('2026-12-09T02:00:00.000Z');
  });

  it('creates an agent meeting without an application', async () => {
    const res = await createEvent(ws.id, input({ kind: 'agent', counterpart: ' doda 山田さん ' }));
    expect(res.ok).toBe(true);
    expect(res.event).toMatchObject({ applicationId: null, company: null, counterpart: 'doda 山田さん' });
    expect(res.suggestion).toBeUndefined();
  });

  it('suggests the next status without changing it', async () => {
    const app = await addApp('A社');
    const res = await createEvent(ws.id, input({ applicationId: app }));
    expect(res.suggestion).toEqual({
      applicationId: app,
      option: expect.objectContaining({ id: ws.options['一次面接'], label: '一次面接' }),
    });
    const [a] = await admin`select status_option_id from applications where id = ${app}`;
    expect(a.status_option_id).toBe(ws.options['書類審査中']);
  });

  it('rejects invalid input, writing nothing', async () => {
    const other = await makeWorkspace(U, '別');
    const foreign = await addApp('よそ', '書類審査中', other.id, other.options);
    await expectRejected(createEvent(ws.id, input({ end: '2026-12-09T10:00' })), t.endBeforeStart);
    await expectRejected(createEvent(ws.id, input({ start: '2026-12-09 10:00' })), t.invalidTime);
    await expectRejected(createEvent(ws.id, input({ start: '2026-02-30T10:00', end: '2026-03-05T10:00' })), t.invalidTime);
    await expectRejected(createEvent(ws.id, input({ start: '0026-12-09T10:00' })), t.invalidTime);
    await expectRejected(createEvent(ws.id, input({ applicationId: foreign })), t.applicationNotFound);
    await expectRejected(createEvent(ws.id, input({ kind: 'lunch' as never })), t.invalidKind);
    await expectRejected(createEvent(ws.id, input({ format: 'zoom' as never })), t.invalidFormat);
    await expectRejected(createEvent(ws.id, input({ counterpart: 'あ'.repeat(101) })), t.counterpartTooLong);
    await expectRejected(createEvent(ws.id, input({ location: 'a'.repeat(2001) })), t.locationTooLong);
    await expectRejected(createEvent(ws.id, input({ note: 'a'.repeat(5001) })), t.noteTooLong);
  });

  it('is rejected in an archived workspace', async () => {
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    await expectRejected(createEvent(ws.id, input()), ja.workspace.archivedReadOnly);
  });
});

describe('updateEvent / deleteEvent', () => {
  it('updates and deletes', async () => {
    const { event } = await createEvent(ws.id, input({ kind: 'agent' }));
    const res = await updateEvent(ws.id, event!.id, input({ kind: 'agent', start: '2026-12-10T15:00', end: '2026-12-10T16:30' }));
    expect(res.ok).toBe(true);
    const [row] = await admin`select starts_at, ends_at from events where id = ${event!.id}`;
    expect((row.starts_at as Date).toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect((row.ends_at as Date).toISOString()).toBe('2026-12-10T07:30:00.000Z');

    await expect(deleteEvent(ws.id, event!.id)).resolves.toEqual({ ok: true });
    expect(await count()).toBe(0);
  });

  it('does not suggest on edit when kind and application are unchanged', async () => {
    const app = await addApp('A社');
    const { event } = await createEvent(ws.id, input({ applicationId: app }));
    const res = await updateEvent(ws.id, event!.id, input({ applicationId: app, note: 'メモ' }));
    expect(res.ok).toBe(true);
    expect(res.suggestion).toBeUndefined();
  });

  it('suggests on edit when kind changes', async () => {
    const app = await addApp('A社', '一次面接');
    const { event } = await createEvent(ws.id, input({ applicationId: app }));
    const res = await updateEvent(ws.id, event!.id, input({ applicationId: app, kind: 'final' }));
    expect(res.suggestion?.option.label).toBe('最終面接');
  });

  it('rejects an event of another workspace', async () => {
    const other = await makeWorkspace(U, '別');
    const [row] = await admin`insert into events (workspace_id, kind, starts_at, ends_at)
      values (${other.id}, 'agent', now(), now() + interval '1 hour') returning id`;
    await expect(updateEvent(ws.id, row.id, input())).resolves.toEqual({ ok: false, error: t.notFound });
    await expect(deleteEvent(ws.id, row.id)).resolves.toEqual({ ok: false, error: t.notFound });
    await expect(deleteEvent(ws.id, 'not-a-uuid')).resolves.toEqual({ ok: false, error: t.notFound });
    expect((await admin`select count(*) from events where id = ${row.id}`)[0].count).toBe('1');
  });

  it('deletes events together with their application', async () => {
    const app = await addApp('A社');
    await createEvent(ws.id, input({ applicationId: app }));
    await createEvent(ws.id, input({ kind: 'agent', start: '2026-12-09T13:00', end: '2026-12-09T14:00' }));
    await admin`delete from applications where id = ${app}`;
    expect(await count()).toBe(1);
  });
});

describe('overlapping events', () => {
  it('rejects an event overlapping another one, naming it', async () => {
    const app = await addApp('A社');
    await createEvent(ws.id, input({ applicationId: app })); // 10:00–11:00
    const taken = t.overlap('A社｜一次面接', '12/9 10:00〜11:00');
    await expectRejected(createEvent(ws.id, input({ kind: 'agent', start: '2026-12-09T10:30', end: '2026-12-09T11:30' })), taken);
    await expectRejected(createEvent(ws.id, input({ kind: 'other', start: '2026-12-09T09:00', end: '2026-12-09T12:00' })), taken);
    await expectRejected(createEvent(ws.id, input({ start: '2026-12-09T10:15', end: '2026-12-09T10:45' })), taken);
  });

  it('names an event crossing midnight with both dates', async () => {
    await createEvent(ws.id, input({ kind: 'agent', counterpart: 'doda', start: '2026-12-09T23:00', end: '2026-12-10T01:00' }));
    await expectRejected(
      createEvent(ws.id, input({ start: '2026-12-10T00:30', end: '2026-12-10T02:00' })),
      t.overlap('doda｜エージェント面談', '12/9 23:00〜12/10 01:00'),
    );
  });

  it('allows events that only touch, and the same time in another workspace', async () => {
    await createEvent(ws.id, input());
    expect((await createEvent(ws.id, input({ start: '2026-12-09T11:00', end: '2026-12-09T12:00' }))).ok).toBe(true);
    expect((await createEvent(ws.id, input({ start: '2026-12-09T09:00', end: '2026-12-09T10:00' }))).ok).toBe(true);
    const other = await makeWorkspace(U, '別');
    expect((await createEvent(other.id, input())).ok).toBe(true);
  });

  it('lets an event move over its own time, but not onto another one', async () => {
    const { event } = await createEvent(ws.id, input());
    await createEvent(ws.id, input({ kind: 'agent', start: '2026-12-09T13:00', end: '2026-12-09T14:00' }));
    expect((await updateEvent(ws.id, event!.id, input({ start: '2026-12-09T10:30', end: '2026-12-09T11:30' }))).ok).toBe(true);
    await expect(
      updateEvent(ws.id, event!.id, input({ start: '2026-12-09T12:30', end: '2026-12-09T13:30' })),
    ).resolves.toEqual({ ok: false, error: t.overlap('エージェント面談', '12/9 13:00〜14:00') });
    const [row] = await admin`select starts_at from events where id = ${event!.id}`;
    expect((row.starts_at as Date).toISOString()).toBe('2026-12-09T01:30:00.000Z');
  });

  it('is also enforced by the database, so two saves at once cannot both succeed', async () => {
    await createEvent(ws.id, input()); // 01:00–02:00 UTC
    await expect(
      admin`insert into events (workspace_id, kind, starts_at, ends_at)
        values (${ws.id}, 'agent', '2026-12-09T01:30:00Z', '2026-12-09T02:30:00Z')`,
    ).rejects.toMatchObject({ code: '23P01' });
  });
});

describe('loadCalendarPage', () => {
  it('returns events overlapping the range and the applications', async () => {
    const app = await addApp('B社');
    await addApp('A社');
    // 週：2026-12-07（月）〜12-13（日）、Asia/Tokyo
    await createEvent(ws.id, input({ kind: 'agent', start: '2026-12-06T23:00', end: '2026-12-07T01:00' })); // 跨進範圍
    await createEvent(ws.id, input({ applicationId: app, start: '2026-12-09T10:00', end: '2026-12-09T11:00' }));
    await createEvent(ws.id, input({ kind: 'agent', start: '2026-12-14T00:00', end: '2026-12-14T01:00' })); // 範圍外
    await createEvent(ws.id, input({ kind: 'agent', start: '2026-12-06T10:00', end: '2026-12-06T11:00' })); // 範圍外

    const page = await loadCalendarPage(ws.id, { view: 'week', date: '2026-12-09' });
    expect(page).toMatchObject({ view: 'week', date: '2026-12-09', timezone: 'Asia/Tokyo' });
    expect(page.events.map((e) => e.startsAt)).toEqual(['2026-12-06T14:00:00.000Z', '2026-12-09T01:00:00.000Z']);
    expect(page.events[1].company).toBe('B社');
    expect(page.applications.map((a) => a.company)).toEqual(['A社', 'B社']);
  });
});

describe('loadHomePage', () => {
  it('returns only the ongoing and upcoming events within 14 days of this workspace', async () => {
    const app = await addApp('A社');
    const other = await makeWorkspace(U, '別');
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const day = 24 * 60;
    const insert = (wsId: string, from: number, to: number, applicationId: string | null = null) =>
      admin`insert into events (workspace_id, kind, application_id, starts_at, ends_at)
        values (${wsId}, 'first', ${applicationId}, ${at(from)}, ${at(to)})`;
    await insert(ws.id, -120, -60); // 已結束
    await insert(ws.id, -30, 30, app); // 進行中
    await insert(ws.id, 3 * day, 3 * day + 60); // 3 天後
    await insert(ws.id, 20 * day, 20 * day + 60); // 超過 14 天
    await insert(other.id, 3 * day, 3 * day + 60); // 別的 workspace

    const page = await loadHomePage(ws.id);
    expect(page.events).toHaveLength(2);
    expect(page.events[0]).toMatchObject({ applicationId: app, company: 'A社' });
    expect(new Date(page.events[1].startsAt).getTime()).toBeGreaterThan(Date.now() + 2 * day * 60_000);
    expect(page.timezone).toBe('Asia/Tokyo');
    expect(page.today).toBe(todayIn(page.timezone));
  });
});

describe('fetchApplicationDetail', () => {
  it('returns only the events linked to the application, oldest first', async () => {
    const a = await addApp('A社');
    const b = await addApp('B社');
    await createEvent(ws.id, input({ applicationId: a, start: '2026-12-16T10:00', end: '2026-12-16T11:00' }));
    await createEvent(ws.id, input({ applicationId: a, start: '2026-12-02T10:00', end: '2026-12-02T11:00' }));
    await createEvent(ws.id, input({ applicationId: b, start: '2026-12-09T10:00', end: '2026-12-09T11:00' }));
    await createEvent(ws.id, input({ applicationId: null, start: '2026-12-10T10:00', end: '2026-12-10T11:00' }));

    const detail = await fetchApplicationDetail(ws.id, a);
    expect(detail.events.map((e) => e.startsAt)).toEqual(['2026-12-02T01:00:00.000Z', '2026-12-16T01:00:00.000Z']);
    expect(detail.events.every((e) => e.company === 'A社')).toBe(true);
    expect(detail.history).toEqual([]);
  });
});

describe('application updated_at', () => {
  it('is touched when a linked event is created, changed or deleted', async () => {
    const a = await addApp('A社');
    const b = await addApp('B社');
    // applications 自己的 trigger 會把 updated_at 設成 now()，所以比較前後的值。
    const stamps = async () =>
      Object.fromEntries(
        (await admin`select id, updated_at from applications where id in (${a}, ${b})`).map((r) => [r.id, r.updated_at.getTime()]),
      ) as Record<string, number>;
    const changed = async (before: Record<string, number>) => {
      const after = await stamps();
      return { a: after[a] > before[a], b: after[b] > before[b] };
    };

    let before = await stamps();
    const { event } = await createEvent(ws.id, input({ applicationId: a }));
    expect(await changed(before)).toEqual({ a: true, b: false });

    // 連結改到 B：A、B 都更新
    before = await stamps();
    await updateEvent(ws.id, event!.id, input({ applicationId: b }));
    expect(await changed(before)).toEqual({ a: true, b: true });

    before = await stamps();
    await deleteEvent(ws.id, event!.id);
    expect(await changed(before)).toEqual({ a: false, b: true });

    // 沒有連結應募的行程不影響
    before = await stamps();
    await createEvent(ws.id, input({ kind: 'agent' }));
    expect(await changed(before)).toEqual({ a: false, b: false });
  });
});
