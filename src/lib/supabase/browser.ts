import { createBrowserClient as createSupabaseBrowserClient } from '@supabase/ssr';

/** Client Component 用的 Supabase client。 */
export function createBrowserClient() {
  return createSupabaseBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
