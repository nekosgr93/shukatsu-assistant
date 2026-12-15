import { describe, expect, it } from 'vitest';
import { DEFAULT_STATUS_OPTIONS } from '@/lib/workspaces/defaults';
import type { StatusOption } from '@/lib/applications/types';
import { autoMapPriority, autoMapStatus, distinctValues, newOptionProblems } from './values';

const options: StatusOption[] = DEFAULT_STATUS_OPTIONS.map((o, i) => ({ ...o, id: `id-${i}` }));
const id = (label: string) => options.find((o) => o.label === label)!.id;

describe('csv values', () => {
  it('lists distinct values with counts, blank included', () => {
    expect(distinctValues({ headers: ['進捗'], rows: [['まだ'], [' まだ '], ['']] }, 0))
      .toEqual([{ value: 'まだ', count: 2 }, { value: '', count: 1 }]);
  });
  it('auto-maps status by exact label and blank to the first option', () => {
    const values = ['書類審査不合格', '', '応募完了', 'コーディングテスト不合格', '書類審査OK'];
    const m = autoMapStatus(values.map((value) => ({ value, count: 1 })), options);
    expect(m['書類審査不合格']).toEqual({ kind: 'existing', optionId: id('書類審査不合格'), stage: 1 });
    expect(m['']).toMatchObject({ kind: 'existing', optionId: id('未応募') });
    expect(m['応募完了']).toEqual({ kind: 'existing', optionId: id('応募完了'), stage: 1 });
    expect(m['コーディングテスト不合格']).toEqual({ kind: 'existing', optionId: id('コーディングテスト不合格'), stage: 1 });
    expect(m['書類審査OK']).toBeNull();
  });
  it('auto-maps priority words and blank', () => {
    expect(autoMapPriority(['High', '普通', '', 'そこそこ'].map((value) => ({ value, count: 1 }))))
      .toEqual({ High: 'high', 普通: 'normal', '': 'normal', そこそこ: null });
  });
  it('rejects new option labels that clash after trimming', () => {
    expect(newOptionProblems([{ key: 'n1', label: ' 内定 ', stage: 4, color: 'gray' }], options)).toHaveLength(1);
    expect(newOptionProblems([{ key: 'n1', label: 'テスト落ち', stage: 1, color: 'gray' }], options)).toEqual([]);
  });
  it('rejects blank, too long and duplicated new labels', () => {
    const d = (key: string, label: string) => ({ key, label, stage: 1 as const, color: 'gray' });
    expect(newOptionProblems([d('a', '  ')], options)).toHaveLength(1);
    expect(newOptionProblems([d('a', 'あ'.repeat(51))], options)).toHaveLength(1);
    // UTF-16 長度與 server 的 zod 一致：絵文字 26 個 = 52 單位
    expect(newOptionProblems([d('a', '😀'.repeat(26))], options)).toHaveLength(1);
    expect(newOptionProblems([d('a', '新'), d('b', '新 ')], options)).toHaveLength(1);
  });
});
