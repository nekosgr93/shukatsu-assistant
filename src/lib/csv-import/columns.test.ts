import { describe, expect, it } from 'vitest';
import { autoMapColumns, mappingProblems } from './columns';

describe('autoMapColumns', () => {
  it('maps the real Notion headers', () => {
    expect(autoMapColumns(['会社', 'メモ', '更新日', '業界', '職種', '進捗', '順位'])).toEqual([
      'company', 'memo', 'updatedOn', 'industry', 'job', 'status', 'priority',
    ]);
  });
  it('maps English and full-width headers, case-insensitively', () => {
    expect(autoMapColumns(['Company', 'STATUS', 'Last edited time', 'ＵＲＬ', 'Something'])).toEqual([
      'company', 'status', 'updatedOn', 'jobUrl', 'skip',
    ]);
  });
  it('maps 応募経路 and Source to the source target', () => {
    expect(autoMapColumns(['会社', '応募経路'])).toEqual(['company', 'source']);
    expect(autoMapColumns(['Company', 'Source'])).toEqual(['company', 'source']);
  });
  it('gives a target to the first matching column only', () => {
    expect(autoMapColumns(['会社', 'Company'])).toEqual(['company', 'skip']);
  });
});

describe('mappingProblems', () => {
  it('reports missing required targets and duplicates', () => {
    expect(mappingProblems(['company', 'status'])).toEqual([]);
    expect(mappingProblems(['memo', 'appendMemo', 'appendMemo'])).toHaveLength(2);
    expect(mappingProblems(['company', 'status', 'memo', 'memo'])).toHaveLength(1);
  });
});
