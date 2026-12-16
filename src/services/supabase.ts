import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Only the public URL and publishable key belong in Vite environment variables. */
export function createHealthClient(url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY): SupabaseClient | null {
  if (!url || !key || url.includes('seu-projeto') || key === 'sua-chave-publicavel') return null;
  return createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }, global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) } });
}
export const healthClient = createHealthClient();
