import type { StatusOption } from '@/lib/applications/types';

/** 編輯器在瀏覽器端維護的草稿：按「保存」前的所有修改都只改這份。 */
export type DraftOption = {
  /** React key：既有選項用 id，新增的用 `new-${n}` */
  rowKey: string;
  /** 新增、尚未保存的為 null */
  id: string | null;
  label: string;
  stage: number | null;
  color: string;
  /** 削除予定（只有既有選項會是 true；新增的直接從草稿拿掉） */
  deleted: boolean;
};

/** 保存時送給 saveStatusOptions 的資料：options 是保存後的完整清單，陣列順序就是顯示順序。 */
export type SaveStatusOptionsInput = {
  options: Array<{ id?: string; label: string; stage: number | null; color: string }>;
  deleteIds: string[];
};

export function toDraft(options: StatusOption[]): DraftOption[] {
  return options.map((o) => ({ rowKey: o.id, id: o.id, label: o.label, stage: o.stage, color: o.color, deleted: false }));
}

export function toPayload(draft: DraftOption[]): SaveStatusOptionsInput {
  return {
    options: draft
      .filter((o) => !o.deleted)
      .map((o) => {
        const fields = { label: o.label.trim(), stage: o.stage, color: o.color };
        return o.id ? { id: o.id, ...fields } : fields;
      }),
    deleteIds: draft.filter((o) => o.deleted && o.id).map((o) => o.id!),
  };
}

/** 草稿保存後的結果是否和原本不同（只差前後空白不算）。 */
export function isDirty(draft: DraftOption[], original: StatusOption[]): boolean {
  return JSON.stringify(toPayload(draft)) !== JSON.stringify(toPayload(toDraft(original)));
}

/** 草稿共用的列：進捗和來源的編輯器都用下面三個函式。 */
type DraftRow = { rowKey: string; id: string | null; deleted: boolean };

export function moveOption<T extends DraftRow>(draft: T[], rowKey: string, dir: 'up' | 'down'): T[] {
  const i = draft.findIndex((o) => o.rowKey === rowKey);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= draft.length) return draft;
  const next = [...draft];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function removeOption<T extends DraftRow>(draft: T[], rowKey: string): T[] {
  return draft.flatMap((o) => {
    if (o.rowKey !== rowKey) return [o];
    return o.id ? [{ ...o, deleted: true }] : [];
  });
}

export function restoreOption<T extends DraftRow>(draft: T[], rowKey: string): T[] {
  return draft.map((o) => (o.rowKey === rowKey ? { ...o, deleted: false } : o));
}
