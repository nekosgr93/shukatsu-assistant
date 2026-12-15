import { z } from 'zod';
import { STATUS_COLORS } from '@/components/badge';
import { PRIORITY_VALUES } from '@/lib/applications/constants';
import { jobUrl, text } from '@/lib/applications/schemas';
import { ja } from '@/messages/ja';
import { MAX_IMPORT_ROWS } from './constants';

const stage = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)], {
  error: ja.statusOptions.invalidStage,
});
const date = z.iso.date({ error: ja.applications.invalidDate }).nullable();

const rowSchema = z.object({
  company: text('company').min(1, { error: ja.applications.companyRequired }),
  jobTitle: text('jobTitle'),
  jobUrl,
  industry: text('industry'),
  priority: z.enum(PRIORITY_VALUES),
  status: z.union([z.object({ optionId: z.string() }), z.object({ newKey: z.string() })]),
  stage,
  memo: text('memo'),
  location: text('location'),
  salary: text('salary'),
  source: z.string().trim().max(50, { error: ja.statusOptions.labelTooLong }),
  updatedOn: date,
  appliedOn: date,
});

const newOptionSchema = z.object({
  key: z.string().min(1),
  label: z.string().trim().min(1, { error: ja.statusOptions.labelRequired }).max(50, { error: ja.statusOptions.labelTooLong }),
  stage,
  color: z.enum(STATUS_COLORS as [string, ...string[]], { error: ja.statusOptions.invalidColor }),
});

/** 匯入資料的驗證。不加 'use server'，讓畫面端也能匯入。 */
export const importPayloadSchema = z
  .object({
    newOptions: z.array(newOptionSchema).max(50),
    rows: z
      .array(rowSchema)
      .min(1, { error: ja.csvImport.noRows })
      .max(MAX_IMPORT_ROWS, {
        error: (iss) => ja.csvImport.tooManyRows(Array.isArray(iss.input) ? iss.input.length : MAX_IMPORT_ROWS + 1),
      }),
  })
  .superRefine((p, ctx) => {
    const keys = p.newOptions.map((o) => o.key);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: ja.common.unexpectedError });
    const known = new Set(keys);
    for (const r of p.rows) {
      if ('newKey' in r.status && !known.has(r.status.newKey)) {
        ctx.addIssue({ code: 'custom', message: ja.common.unexpectedError });
        break;
      }
    }
  });
