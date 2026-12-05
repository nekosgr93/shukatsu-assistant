import { createBrowserClient as createSupabaseBrowserClient } from '@supabase/ssr';
import type { Database } from './database.types';

/** Client Component 用的 Supabase client。 */
export function createBrowserClient() {
  return createSupabaseBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
