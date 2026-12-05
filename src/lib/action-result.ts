/** Server Action 的統一回傳格式；error／message 都是 ja.ts 裡的文字。 */
export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; needsVerification?: boolean; email?: string };

export const initialActionState = null as ActionResult | null;

/** zod 驗證失敗時，取第一個錯誤訊息。 */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? '';
}
