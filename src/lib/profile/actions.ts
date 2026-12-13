'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { firstIssue, pickValues, type ActionResult } from '@/lib/action-result';
import { auth } from '@/lib/auth/auth';
import { requireUser } from '@/lib/auth/require-user';
import { deleteUser } from '@/lib/auth/users';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { profiles } from '@/lib/db/schema';
import { ja } from '@/messages/ja';
import { ACCOUNT_DELETE_CONFIRMATION, profileSchema } from './schemas';

export async function updateProfile(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const values = pickValues(formData, ['displayName', 'notifyEmail', 'timezone', 'digestTime']);

  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  try {
    await withUser((tx, user) =>
      tx
        .update(profiles)
        .set({
          displayName: parsed.data.displayName,
          notifyEmail: parsed.data.notifyEmail,
          timezone: parsed.data.timezone,
          digestEnabled: parsed.data.digestEnabled,
          digestTime: parsed.data.digestTime,
        })
        .where(eq(profiles.userId, user.id)),
    );
  } catch (e) {
    // DB 也會檢查時區與寄送時間（見 migration 20261206000001），被擋下時回傳對應訊息。
    const pg = pgErrorOf(e);
    if (pg?.message.includes('invalid timezone')) {
      return { ok: false, error: ja.profile.invalidTimezone, values };
    }
    if (pg?.constraint === 'profiles_digest_time_check') {
      return { ok: false, error: ja.profile.invalidDigestTime, values };
    }
    return { ok: false, error: ja.common.unexpectedError, values };
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: ja.common.saved };
}

/** 刪除帳號：DB 的 cascade 會一併刪除 profile、session、workspace 與其下所有資料。 */
export async function deleteAccount(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { user } = await requireUser();

  if (formData.get('confirmation') !== ACCOUNT_DELETE_CONFIRMATION) {
    return { ok: false, error: ja.profile.deleteMismatch };
  }

  try {
    await deleteUser(user.id);
  } catch {
    return { ok: false, error: ja.common.unexpectedError };
  }

  // 帳號和 session 已不存在，登出只是為了清掉這個瀏覽器的 cookie，失敗也沒關係。
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {}
  redirect('/login');
}
