// 去掉前後空白（含 U+00A0）；單行欄位把換行換成一個空白
export function cleanCell(v: string, multiline: boolean): string {
  const s = v.replace(/\u00a0/g, ' ').trim();
  return multiline ? s : s.replace(/\r\n|\n|\r/g, ' ');
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// 後面可接時間（3:00 PM、15:00），只取日期
const TIME = String.raw`(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)?`;
const NUMERIC = new RegExp(String.raw`^(\d{4})[/-](\d{1,2})[/-](\d{1,2})${TIME}$`);
const ENGLISH = new RegExp(String.raw`^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})${TIME}$`);

function build(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseImportDate(v: string): { ok: true; value: string | null } | { ok: false } {
  const s = v.trim();
  if (s === '') return { ok: true, value: null };
  let y: number, m: number, d: number;
  const n = NUMERIC.exec(s);
  if (n) {
    [y, m, d] = [Number(n[1]), Number(n[2]), Number(n[3])];
  } else {
    const e = ENGLISH.exec(s);
    if (!e) return { ok: false };
    const name = e[1].toLowerCase();
    const idx = MONTHS.findIndex((full) => full === name || (name.length >= 3 && full.startsWith(name)));
    if (idx < 0) return { ok: false };
    [y, m, d] = [Number(e[3]), idx + 1, Number(e[2])];
  }
  const value = build(y, m, d);
  return value ? { ok: true, value } : { ok: false };
}

export function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false; // 不是網址
  }
}

export function splitJobCell(v: string): { jobTitle: string; jobUrl: string } {
  return isHttpUrl(v) ? { jobTitle: '', jobUrl: v } : { jobTitle: v, jobUrl: '' };
}
