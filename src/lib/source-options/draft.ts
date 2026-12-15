import type { SourceOption } from '@/lib/applications/types';

/** 來源編輯器的草稿：和進捗選項的 DraftOption 相同，但沒有到達階段。 */
export type SourceDraftOption = {
  /** React key：既有選項用 id，新增的用 `new-${n}` */
  rowKey: string;
  /** 新增、尚未保存的為 null */
  id: string | null;
  label: string;
  color: string;
  /** 削除予定（只有既有選項會是 true；新增的直接從草稿拿掉） */
  deleted: boolean;
};

/** 保存時送給 saveSourceOptions 的資料：options 是保存後的完整清單，陣列順序就是顯示順序。 */
export type SaveSourceOptionsInput = {
  options: Array<{ id?: string; label: string; color: string }>;
  deleteIds: string[];
};

export function toDraft(options: SourceOption[]): SourceDraftOption[] {
  return options.map((o) => ({ rowKey: o.id, id: o.id, label: o.label, color: o.color, deleted: false }));
}

export function toPayload(draft: SourceDraftOption[]): SaveSourceOptionsInput {
  return {
    options: draft
      .filter((o) => !o.deleted)
      .map((o) => {
        const fields = { label: o.label.trim(), color: o.color };
        return o.id ? { id: o.id, ...fields } : fields;
      }),
    deleteIds: draft.filter((o) => o.deleted && o.id).map((o) => o.id!),
  };
}

/** 草稿保存後的結果是否和原本不同（只差前後空白不算）。 */
export function isDirty(draft: SourceDraftOption[], original: SourceOption[]): boolean {
  return JSON.stringify(toPayload(draft)) !== JSON.stringify(toPayload(toDraft(original)));
}
