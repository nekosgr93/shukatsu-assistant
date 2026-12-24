import { z } from 'zod';
import { ja } from '@/messages/ja';
import {
  COLUMN_IDS,
  DEFAULT_HIDDEN_COLUMNS,
  MAX_BATCH,
  NO_SOURCE,
  PRIORITY_VALUES,
  TEXT_LIMITS,
  type ColumnId,
  type Priority,
} from './constants';

const col = ja.applications.columns;

export function text(field: keyof typeof TEXT_LIMITS) {
  const max = TEXT_LIMITS[field];
  return z
    .string()
    .trim()
    .max(max, { error: ja.applications.tooLong(col[field], max) });
}

/** 求人 URL：空字串，或 http/https 的 URL（javascript: 等一律拒絕）。 */
export const jobUrl = text('jobUrl').refine(
  (v) => {
    if (v === '') return true;
    try {
      const u = new URL(v);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { error: ja.applications.invalidUrl },
);

/** 行內編輯與詳細側欄可以修改的欄位（進捗另外走 changeStatus）。 */
export const applicationPatchSchema = z
  .object({
    company: text('company').min(1, { error: ja.applications.companyRequired }),
    jobTitle: text('jobTitle'),
    industry: text('industry'),
    priority: z.enum(PRIORITY_VALUES),
    memo: text('memo'),
    jobUrl,
    appliedOn: z.iso.date({ error: ja.applications.invalidDate }).nullable(),
    location: text('location'),
    salary: text('salary'),
    sourceOptionId: z.uuid().nullable(),
  })
  .partial()
  .strict();

export type ApplicationPatch = z.infer<typeof applicationPatchSchema>;

/** 新增應募：会社必填，其餘可編輯欄位與進捗選填（新增的 popup 一次送出）。 */
export const createApplicationSchema = applicationPatchSchema.extend({
  company: applicationPatchSchema.shape.company.unwrap(),
  statusOptionId: z.uuid().optional(),
});

export type CreateApplicationInput = z.input<typeof createApplicationSchema>;

export const idsSchema = z
  .array(z.uuid())
  .min(1, { error: ja.applications.nothingSelected })
  .max(MAX_BATCH, { error: ja.applications.tooMany });

// ---- 儲存的檢視 ----

const columnIdSchema = z.enum(COLUMN_IDS);
const dateSchema = z.iso.date();

export const viewFiltersSchema = z.object({
  statusOptionIds: z.array(z.string()).optional(),
  priorities: z.array(z.enum(PRIORITY_VALUES)).optional(),
  industries: z.array(z.string()).optional(),
  /** 來源 id；NO_SOURCE 代表未設定 */
  sourceOptionIds: z.array(z.string()).optional(),
  updatedFrom: dateSchema.optional(),
  updatedTo: dateSchema.optional(),
  minStage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
});

export const viewSortSchema = z.array(z.object({ id: columnIdSchema, desc: z.boolean() })).max(COLUMN_IDS.length);

export const viewColumnsSchema = z.object({
  hidden: z.array(columnIdSchema),
  widths: z.partialRecord(columnIdSchema, z.number().int().min(60).max(1200)),
});

export const viewStateSchema = z.object({
  filters: viewFiltersSchema,
  sort: viewSortSchema,
  columns: viewColumnsSchema,
});

export type ViewFilters = z.infer<typeof viewFiltersSchema>;
export type ViewState = {
  filters: ViewFilters;
  sort: { id: ColumnId; desc: boolean }[];
  columns: { hidden: ColumnId[]; widths: Partial<Record<ColumnId, number>> };
};

export const DEFAULT_VIEW: ViewState = {
  filters: {},
  sort: [],
  columns: { hidden: [...DEFAULT_HIDDEN_COLUMNS], widths: {} },
};

/**
 * 讀出儲存的檢視。三個部分各自驗證，壞掉的部分用預設值；
 * 已刪除的進捗、來源選項 id 會被移除（不讓舊的檢視把頁面弄壞）；來源的「未設定」（NO_SOURCE）保留。
 */
export function parseViewState(
  raw: { filters: unknown; sort: unknown; columns: unknown } | null,
  optionIds: readonly string[],
  sourceOptionIds: readonly string[],
): ViewState {
  if (!raw) return DEFAULT_VIEW;
  const filters = viewFiltersSchema.safeParse(raw.filters);
  const sort = viewSortSchema.safeParse(raw.sort);
  const columns = viewColumnsSchema.safeParse(raw.columns);

  const f: ViewFilters = filters.success ? { ...filters.data } : {};
  if (f.statusOptionIds) {
    const known = new Set(optionIds);
    f.statusOptionIds = f.statusOptionIds.filter((id) => known.has(id));
    if (f.statusOptionIds.length === 0) delete f.statusOptionIds;
  }
  if (f.sourceOptionIds) {
    const known = new Set([...sourceOptionIds, NO_SOURCE]);
    f.sourceOptionIds = f.sourceOptionIds.filter((id) => known.has(id));
    if (f.sourceOptionIds.length === 0) delete f.sourceOptionIds;
  }

  return {
    filters: f,
    sort: sort.success ? sort.data : DEFAULT_VIEW.sort,
    columns: columns.success ? columns.data : DEFAULT_VIEW.columns,
  };
}

export type { ColumnId, Priority };
