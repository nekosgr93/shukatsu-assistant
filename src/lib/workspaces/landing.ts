export type WorkspaceSummary = {
  id: string;
  name: string;
  archivedAt: string | null;
  createdAt: string;
};

/**
 * 登入後要去哪：未封存的 workspace 中最新建立的那一個；
 * 沒有未封存的（包含一個都沒有）就去建立新的。不依賴陣列順序。
 */
export function pickLandingPath(workspaces: WorkspaceSummary[]): string {
  let newest: WorkspaceSummary | undefined;
  for (const ws of workspaces) {
    if (ws.archivedAt) continue;
    if (!newest || Date.parse(ws.createdAt) > Date.parse(newest.createdAt)) newest = ws;
  }
  return newest ? `/workspaces/${newest.id}` : '/workspaces/new';
}
