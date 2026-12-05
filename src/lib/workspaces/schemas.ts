import { z } from 'zod';
import { ja } from '@/messages/ja';

export const workspaceInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: ja.workspace.nameRequired })
    .max(100, { error: ja.workspace.nameTooLong }),
  startedOn: z.iso.date({ error: ja.workspace.invalidDate }),
  note: z.string().max(2000, { error: ja.workspace.noteTooLong }).default(''),
});

export type WorkspaceInput = z.infer<typeof workspaceInputSchema>;

/** 只用來在查詢前擋掉明顯不是 uuid 的 id，避免 DB 報錯變成 500。 */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
