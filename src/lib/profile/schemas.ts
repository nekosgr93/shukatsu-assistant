import { z } from 'zod';
import { ja } from '@/messages/ja';

export const ACCOUNT_DELETE_CONFIRMATION = '削除する';

/** 時區選項：IANA 時區清單（部分環境不含 UTC，另外補上）。 */
export function supportedTimezones(): string[] {
  const zones = Intl.supportedValuesOf('timeZone');
  return zones.includes('UTC') ? zones : [...zones, 'UTC'];
}

const DIGEST_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const profileSchema = z.object({
  displayName: z.string().trim().max(50, { error: ja.profile.displayNameTooLong }),
  notifyEmail: z.string().trim().pipe(z.email({ error: ja.auth.invalidEmail })),
  timezone: z.string().refine((tz) => supportedTimezones().includes(tz), {
    error: ja.profile.invalidTimezone,
  }),
  // checkbox：勾選時送出 "on"，沒勾時欄位不存在。
  digestEnabled: z
    .string()
    .optional()
    .transform((v) => v === 'on'),
  // 每 5 分鐘掃描一次，所以只接受 5 分鐘單位。
  digestTime: z.string().refine((t) => DIGEST_TIME.test(t) && Number(t.slice(3, 5)) % 5 === 0, {
    error: ja.profile.invalidDigestTime,
  }),
});
