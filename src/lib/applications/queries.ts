import 'server-only';
import { and, asc, desc, eq } from 'drizzle-orm';
import { withUser } from '@/lib/db';
import { applications, events, savedViews, sourceOptions, statusChanges, statusOptions } from '@/lib/db/schema';
import { eventColumns, toCalendarEvent } from '@/lib/events/queries';
import { getOwnedWorkspace, getProfile, type Workspace } from '@/lib/workspaces/queries';
import { parseViewState, type ViewState } from './schemas';
import type { ApplicationDetail, ApplicationRow, SourceOption, StatusOption } from './types';

/** 列表一列需要的欄位（select 用）。 */
export const applicationRowColumns = {
  id: applications.id,
  company: applications.company,
  jobTitle: applications.jobTitle,
  industry: applications.industry,
  priority: applications.priority,
  statusOptionId: applications.statusOptionId,
  stage: applications.stage,
  memo: applications.memo,
  jobUrl: applications.jobUrl,
  appliedOn: applications.appliedOn,
  location: applications.location,
  salary: applications.salary,
  sourceOptionId: applications.sourceOptionId,
  postingText: applications.postingText,
  createdAt: applications.createdAt,
  updatedAt: applications.updatedAt,
};

export const statusOptionColumns = {
  id: statusOptions.id,
  label: statusOptions.label,
  stage: statusOptions.stage,
  color: statusOptions.color,
  sortOrder: statusOptions.sortOrder,
};

export const sourceOptionColumns = {
  id: sourceOptions.id,
  label: sourceOptions.label,
  color: sourceOptions.color,
  sortOrder: sourceOptions.sortOrder,
};

/** 應募一覽頁需要的全部資料（一個 workspace 數百筆以內，一次全部載入）。 */
export async function loadApplicationsPage(workspaceId: string): Promise<{
  workspace: Workspace;
  applications: ApplicationRow[];
  options: StatusOption[];
  sourceOptions: SourceOption[];
  view: ViewState;
  timezone: string;
}> {
  const [workspace, profile] = await Promise.all([getOwnedWorkspace(workspaceId), getProfile()]);

  const { rows, options, sources, saved } = await withUser(async (tx) => {
    const rows = await tx
      .select(applicationRowColumns)
      .from(applications)
      .where(eq(applications.workspaceId, workspace.id))
      .orderBy(asc(applications.createdAt));
    const options = await tx
      .select(statusOptionColumns)
      .from(statusOptions)
      .where(eq(statusOptions.workspaceId, workspace.id))
      .orderBy(asc(statusOptions.sortOrder));
    const sources = await tx
      .select(sourceOptionColumns)
      .from(sourceOptions)
      .where(eq(sourceOptions.workspaceId, workspace.id))
      .orderBy(asc(sourceOptions.sortOrder));
    const [saved] = await tx
      .select({ filters: savedViews.filters, sort: savedViews.sort, columns: savedViews.columns })
      .from(savedViews)
      .where(eq(savedViews.workspaceId, workspace.id));
    return { rows, options, sources, saved };
  });

  return {
    workspace,
    applications: rows,
    options,
    sourceOptions: sources,
    view: parseViewState(saved ?? null, options.map((o) => o.id), sources.map((o) => o.id)),
    timezone: profile.timezone,
  };
}

/** 詳細側欄的資料：進捗變更紀錄（新的在前）和這筆應募的行程（舊的在前）。應募不屬於這個 workspace 時兩個都是空陣列。 */
export async function getApplicationDetail(workspaceId: string, applicationId: string): Promise<ApplicationDetail> {
  const workspace = await getOwnedWorkspace(workspaceId);
  return withUser(async (tx) => {
    const history = await tx
      .select({ fromLabel: statusChanges.fromLabel, toLabel: statusChanges.toLabel, changedAt: statusChanges.changedAt })
      .from(statusChanges)
      .innerJoin(applications, eq(applications.id, statusChanges.applicationId))
      .where(and(eq(applications.workspaceId, workspace.id), eq(statusChanges.applicationId, applicationId)))
      .orderBy(desc(statusChanges.changedAt));
    const rows = await tx
      .select(eventColumns)
      .from(events)
      .leftJoin(applications, eq(applications.id, events.applicationId))
      .where(and(eq(events.workspaceId, workspace.id), eq(events.applicationId, applicationId)))
      .orderBy(asc(events.startsAt));
    return { history, events: rows.map(toCalendarEvent) };
  });
}
