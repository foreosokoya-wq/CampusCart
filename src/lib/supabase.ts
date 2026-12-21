import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase environment variables. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local (see .env.example).',
  )
}

/**
 * Shared Supabase client for the frontend.
 *
 * Security note: Only use the public anon key in browser code.
 * Never expose a service_role key or other privileged credentials here;
 * access control is enforced by PostgreSQL Row Level Security (RLS) and RPCs.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
