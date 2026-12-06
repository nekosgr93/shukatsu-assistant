// db 測試只能連本機：防止誤連正式環境。
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function assertLocalOnly() {
  for (const key of ['DATABASE_URL', 'DATABASE_ADMIN_URL', 'NEXT_PUBLIC_SUPABASE_URL']) {
    const value = process.env[key];
    if (!value) throw new Error(`${key} が設定されていません（.env.local を確認してください）`);
    const host = new URL(value).hostname;
    if (!LOCAL_HOSTS.has(host) && !LOCAL_HOSTS.has(`[${host}]`)) {
      throw new Error(`db テストはローカルの Supabase でのみ実行できます：${key} の host が ${host} になっています`);
    }
  }
}
