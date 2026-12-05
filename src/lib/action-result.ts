/** Server Action／表單 action 的統一回傳格式；error／message 都是 ja.ts 裡的文字。 */
export type ActionResult =
  | { ok: true; message?: string }
  | {
      ok: false;
      error: string;
      needsVerification?: boolean;
      /**
       * 使用者送出的值。React 19 的 <form action> 送出後會把欄位重設回 defaultValue，
       * 失敗時把值帶回來當 defaultValue，使用者就不用重新輸入。密碼一律不放進來。
       */
      values?: Record<string, string>;
    };

/** zod 驗證失敗時，取第一個錯誤訊息。 */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? '';
}

/** 從 FormData 取出指定欄位的字串值（不要傳入密碼欄位）。 */
export function pickValues(formData: FormData, keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')]));
}

/** 表單元件用：action 失敗時取回送出的值。 */
export function submittedValues(state: ActionResult | null): Record<string, string> | undefined {
  return state && !state.ok ? state.values : undefined;
}
