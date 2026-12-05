'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { firstIssue, pickValues, type ActionResult } from '@/lib/action-result';
import { requireUser } from '@/lib/auth/require-user';
import { createAdminClient } from '@/lib/supabase/admin';
import { ja } from '@/messages/ja';
import { ACCOUNT_DELETE_CONFIRMATION, profileSchema } from './schemas';

export async function updateProfile(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const values = pickValues(formData, ['displayName', 'notifyEmail', 'timezone', 'digestTime']);

  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: parsed.data.displayName,
      notify_email: parsed.data.notifyEmail,
      timezone: parsed.data.timezone,
      digest_enabled: parsed.data.digestEnabled,
      digest_time: parsed.data.digestTime,
    })
    .eq('user_id', user.id);

  if (error) {
    // DB 也會檢查時區與寄送時間（見 migration 20261206000001），被擋下時回傳對應訊息。
    if (error.message.includes('invalid timezone')) {
      return { ok: false, error: ja.profile.invalidTimezone, values };
    }
    if (error.message.includes('profiles_digest_time_check')) {
      return { ok: false, error: ja.profile.invalidDigestTime, values };
    }
    return { ok: false, error: ja.common.unexpectedError, values };
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: ja.common.saved };
}

/** 刪除帳號：DB 的 cascade 會一併刪除 profile、workspace 與其下所有資料。 */
export async function deleteAccount(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase, user } = await requireUser();

  if (formData.get('confirmation') !== ACCOUNT_DELETE_CONFIRMATION) {
    return { ok: false, error: ja.profile.deleteMismatch };
  }

  const { error } = await createAdminClient().auth.admin.deleteUser(user.id);
  if (error) return { ok: false, error: ja.common.unexpectedError };

  // 帳號已不存在，登出只是為了清掉這個瀏覽器的 cookie，失敗也沒關係。
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  redirect('/login');
}
