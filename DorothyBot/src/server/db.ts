import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicEnv, getSupabaseServerEnv } from './env';

let cachedServiceClient: SupabaseClient | null = null;
let cachedAnonClient: SupabaseClient | null = null;

/**
 * Supabase client using the service_role key for server-side RPCs,
 * webhook inbox, bot sessions, Storage uploads, and cleanup sweeps.
 */
export function getServiceDb(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('getServiceDb must never be called from the browser.');
  }
  if (!cachedServiceClient) {
    const { supabaseUrl, supabaseServiceRoleKey } = getSupabaseServerEnv();
    cachedServiceClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedServiceClient;
}

/**
 * Supabase client using the public anon key for RLS-enforced catalog reads.
 */
export function getAnonDb(): SupabaseClient {
  if (!cachedAnonClient) {
    const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
    cachedAnonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedAnonClient;
}
