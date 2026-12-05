import { redirect } from 'next/navigation';
import { pickLandingPath } from '@/lib/workspaces/landing';
import { listWorkspaces } from '@/lib/workspaces/queries';

/** 登入後的入口：開啟最新建立的未封存 workspace，沒有就引導建立。 */
export default async function Home() {
  const workspaces = await listWorkspaces();
  redirect(pickLandingPath(workspaces));
}
